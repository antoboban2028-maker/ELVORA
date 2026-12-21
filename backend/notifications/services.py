from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import IntegrityError
from django.utils import timezone

from dryers.models import Dryer, DryerBooking
from lots.models import Bid, Lot
from payments.models import PaymentTransaction

from .models import DismissedPeriodicEvent, Notification

PERIODIC_EVENT_PREFIXES = (
    'buyer_ending_soon:',
    'admin_pending_digest:',
    'admin_overdue_auction:',
)

AUCTION_ENDING_SOON_HOURS = 6


def _safe_target_url(url: str) -> str:
    clean = (url or '').strip()
    if clean.startswith('/'):
        return clean[:200]
    return ''


def _user_role(user) -> str:
    if not user or not user.is_authenticated:
        return ''
    if user.is_superuser:
        return 'admin'
    profile = getattr(user, 'profile', None)
    return profile.role if profile else ''


def create_notification(
    *,
    recipient,
    title: str,
    message: str,
    category: str = 'lot',
    event_type: str = 'general',
    target_url: str = '',
    event_key: str | None = None,
):
    """Create a notification idempotently when event_key is supplied."""
    if not recipient or not getattr(recipient, 'id', None):
        return None

    clean_title = (title or '').strip()[:160]
    clean_message = (message or '').strip()
    clean_target = _safe_target_url(target_url)
    clean_key = (event_key or '').strip()[:160] or None

    if clean_key:
        try:
            obj, _ = Notification.objects.get_or_create(
                recipient=recipient,
                event_key=clean_key,
                defaults={
                    'title': clean_title,
                    'message': clean_message,
                    'category': category,
                    'event_type': event_type,
                    'target_url': clean_target,
                },
            )
            return obj
        except IntegrityError:
            return Notification.objects.filter(
                recipient=recipient,
                event_key=clean_key,
            ).first()

    return Notification.objects.create(
        recipient=recipient,
        title=clean_title,
        message=clean_message,
        category=category,
        event_type=event_type,
        target_url=clean_target,
    )


def create_notifications_for_users(
    *,
    recipients,
    title: str,
    message: str,
    category: str = 'lot',
    event_type: str = 'general',
    target_url: str = '',
    event_key: str | None = None,
):
    """Bulk-create deduplicated notifications across multiple users."""
    clean_title = (title or '').strip()[:160]
    clean_message = (message or '').strip()
    clean_target = _safe_target_url(target_url)
    clean_key = (event_key or '').strip()[:160] or None

    unique_users = []
    seen_ids = set()
    for user in recipients:
        uid = getattr(user, 'id', None)
        if uid and uid not in seen_ids:
            seen_ids.add(uid)
            unique_users.append(user)

    if not unique_users:
        return []

    objs = [
        Notification(
            recipient=user,
            title=clean_title,
            message=clean_message,
            category=category,
            event_type=event_type,
            target_url=clean_target,
            event_key=clean_key,
        )
        for user in unique_users
    ]
    return Notification.objects.bulk_create(objs, ignore_conflicts=True)


def _active_admins():
    return list(User.objects.filter(is_superuser=True, is_active=True))


def _active_buyers():
    return list(
        User.objects.filter(
            is_active=True,
            is_superuser=False,
            profile__role='buyer',
        )
    )


def handle_lot_post_save(
    lot_id: int,
    created: bool,
    prev_state: dict | None,
    saved_state: dict | None = None,
):
    """Dispatch farmer, buyer, and admin notifications after Lot commit."""
    lot = Lot.objects.select_related('farmer', 'winner').filter(pk=lot_id).first()
    if not lot:
        return

    state = saved_state or {}
    new_status = state.get('status', lot.status)
    new_payment_status = state.get('payment_status', lot.payment_status)
    new_end_time = state.get('auction_end_time', lot.auction_end_time)
    new_winner_id = state.get('winner_id', lot.winner_id)
    new_winning_bid = state.get('winning_bid', lot.winning_bid)

    end_token = (
        new_end_time.strftime('%Y%m%d%H%M%S')
        if new_end_time
        else 'open'
    )

    if created:
        create_notification(
            recipient=lot.farmer,
            title=f"Lot Submitted: {lot.lot_name}",
            message=(
                f"Your {lot.quantity} kg {lot.grade or 'cardamom'} lot "
                f"'{lot.lot_name}' was submitted and is awaiting administrator review."
            ),
            category='lot',
            event_type='lot_submitted',
            target_url='/my-lots',
            event_key=f"lot_submitted:{lot.id}",
        )

        if new_status == 'pending':
            create_notifications_for_users(
                recipients=_active_admins(),
                title=f"New Lot Pending Approval: {lot.lot_name}",
                message=(
                    f"Farmer {lot.farmer.username} submitted '{lot.lot_name}' "
                    f"({lot.quantity} kg, ₹{lot.price_per_kg}/kg) for approval."
                ),
                category='admin',
                event_type='admin_lot_pending',
                target_url='/admin-dashboard',
                event_key=f"admin_lot_pending:{lot.id}",
            )
        elif new_status == 'approved':
            create_notifications_for_users(
                recipients=_active_buyers(),
                title=f"Auction Live: {lot.lot_name}",
                message=(
                    f"New {lot.grade or 'cardamom'} auction ({lot.quantity} kg from "
                    f"{lot.location or 'verified estate'}, starting at ₹{lot.price_per_kg}/kg) is open for bidding."
                ),
                category='auction',
                event_type='auction_starting',
                target_url='/browse-lots',
                event_key=f"buyer_auction_live:{lot.id}:{end_token}",
            )
        return

    if not prev_state:
        return

    old_status = prev_state.get('status')

    # Admin approved -> notify farmer + all buyers that auction is starting/scheduled
    if old_status != 'approved' and new_status == 'approved':
        end_label = (
            timezone.localtime(new_end_time).strftime('%d %b %Y, %I:%M %p')
            if new_end_time
            else 'until manually closed'
        )
        create_notification(
            recipient=lot.farmer,
            title=f"Lot Approved: {lot.lot_name}",
            message=(
                f"Your lot '{lot.lot_name}' has been approved by an administrator. "
                f"Auction bidding is now live (closes {end_label})."
            ),
            category='lot',
            event_type='lot_approved',
            target_url='/my-lots',
            event_key=f"lot_approved:{lot.id}:{end_token}",
        )
        create_notifications_for_users(
            recipients=_active_buyers(),
            title=f"Auction Starting: {lot.lot_name}",
            message=(
                f"Bidding is open for {lot.lot_name} ({lot.quantity} kg, "
                f"{lot.grade or 'Standard'} grade, starting ₹{lot.price_per_kg}/kg)."
            ),
            category='auction',
            event_type='auction_starting',
            target_url='/browse-lots',
            event_key=f"buyer_auction_live:{lot.id}:{end_token}",
        )

    # Admin rejected -> notify farmer
    elif old_status != 'rejected' and new_status == 'rejected':
        create_notification(
            recipient=lot.farmer,
            title=f"Lot Rejected: {lot.lot_name}",
            message=(
                f"Your lot '{lot.lot_name}' was rejected during administrator review. "
                f"Please review the details or submit an updated lot."
            ),
            category='lot',
            event_type='lot_rejected',
            target_url='/my-lots',
            event_key=f"lot_rejected:{lot.id}",
        )

    # Auction completed & sold -> notify farmer, winner (+ payment pending), and losing bidders
    elif old_status != 'sold' and new_status == 'sold':
        winner_user = (
            User.objects.filter(pk=new_winner_id).first()
            if new_winner_id
            else lot.winner
        )
        total_payable = (
            (new_winning_bid * lot.quantity).quantize(Decimal('0.01'))
            if new_winning_bid is not None
            else Decimal('0.00')
        )
        winner_name = winner_user.username if winner_user else 'winning buyer'

        create_notification(
            recipient=lot.farmer,
            title=f"Auction Completed: {lot.lot_name}",
            message=(
                f"Auction closed! Your lot '{lot.lot_name}' was sold to {winner_name} "
                f"at ₹{new_winning_bid}/kg (Total ₹{total_payable})."
            ),
            category='auction',
            event_type='auction_completed',
            target_url='/my-lots',
            event_key=f"farmer_auction_sold:{lot.id}",
        )

        if winner_user:
            create_notification(
                recipient=winner_user,
                title=f"Auction Won: {lot.lot_name}",
                message=(
                    f"Congratulations! You won '{lot.lot_name}' ({lot.quantity} kg) "
                    f"at ₹{new_winning_bid}/kg for a total payable of ₹{total_payable}."
                ),
                category='auction',
                event_type='auction_won',
                target_url='/buyer-payments',
                event_key=f"buyer_auction_won:{lot.id}",
            )

            if new_payment_status == 'pending_payment':
                create_notification(
                    recipient=winner_user,
                    title=f"Payment Pending: {lot.lot_name}",
                    message=(
                        f"Total payable: ₹{total_payable}. Confirm your simulated UPI, "
                        f"Bank Transfer, or Cash payment for '{lot.lot_name}'."
                    ),
                    category='payment',
                    event_type='payment_pending',
                    target_url='/buyer-payments',
                    event_key=f"buyer_payment_pending:{lot.id}",
                )

        losing_buyer_ids = list(
            Bid.objects.filter(lot=lot)
            .exclude(buyer_id=new_winner_id)
            .values_list('buyer_id', flat=True)
            .distinct()
        )
        if losing_buyer_ids:
            losing_buyers = list(User.objects.filter(pk__in=losing_buyer_ids))
            create_notifications_for_users(
                recipients=losing_buyers,
                title=f"Auction Ended: {lot.lot_name}",
                message=(
                    f"Bidding on '{lot.lot_name}' closed at ₹{new_winning_bid}/kg. "
                    f"Another buyer won this auction."
                ),
                category='auction',
                event_type='auction_lost',
                target_url='/my-bids',
                event_key=f"buyer_auction_lost:{lot.id}",
            )

    # Auction completed with no bids -> notify farmer
    elif old_status != 'unsold' and new_status == 'unsold':
        create_notification(
            recipient=lot.farmer,
            title=f"Auction Ended Unsold: {lot.lot_name}",
            message=f"The auction for '{lot.lot_name}' closed without receiving any bids.",
            category='auction',
            event_type='auction_completed',
            target_url='/my-lots',
            event_key=f"farmer_auction_unsold:{lot.id}",
        )


def handle_bid_created(bid_id: int):
    """Notify lot farmer on new bid and previous highest bidder if outbid."""
    bid = Bid.objects.select_related('lot', 'lot__farmer', 'buyer').filter(pk=bid_id).first()
    if not bid:
        return

    create_notification(
        recipient=bid.lot.farmer,
        title=f"New Bid on {bid.lot.lot_name}",
        message=f"{bid.buyer.username} placed a bid of ₹{bid.amount}/kg on '{bid.lot.lot_name}'.",
        category='auction',
        event_type='new_bid',
        target_url='/my-lots',
        event_key=f"new_bid:{bid.id}",
    )

    prev_top = (
        Bid.objects.filter(lot=bid.lot)
        .exclude(pk=bid.pk)
        .select_related('buyer')
        .order_by('-amount', '-created_at')
        .first()
    )
    if prev_top and prev_top.buyer_id != bid.buyer_id:
        create_notification(
            recipient=prev_top.buyer,
            title=f"Outbid on {bid.lot.lot_name}",
            message=(
                f"A higher bid of ₹{bid.amount}/kg was placed on '{bid.lot.lot_name}'. "
                f"Place a higher bid before the auction closes."
            ),
            category='auction',
            event_type='auction_outbid',
            target_url='/browse-lots',
            event_key=f"buyer_outbid:{bid.id}:{prev_top.buyer_id}",
        )


def handle_payment_tx_post_save(
    tx_id: int,
    created: bool,
    prev_state: dict | None,
    saved_state: dict | None = None,
):
    """Notify farmer, buyer, and admin on payment confirmation & verification changes."""
    tx = (
        PaymentTransaction.objects.select_related('lot', 'lot__farmer', 'lot__winner')
        .filter(pk=tx_id)
        .first()
    )
    if not tx:
        return

    state = saved_state or {}
    new_status = state.get('status', tx.status)
    saved_remarks = state.get('admin_remarks', tx.admin_remarks)

    lot = tx.lot
    buyer = lot.winner
    farmer = lot.farmer
    buyer_name = buyer.username if buyer else 'Buyer'
    method_label = tx.get_payment_method_display()

    if created:
        create_notification(
            recipient=farmer,
            title=f"Payment Submitted: {lot.lot_name}",
            message=(
                f"{buyer_name} submitted a simulated {method_label} payment confirmation of "
                f"₹{tx.amount} (Ref: {tx.transaction_id}). Awaiting administrator verification."
            ),
            category='payment',
            event_type='payment_submitted',
            target_url='/farmer-payments',
            event_key=f"farmer_tx_submitted:{tx.id}",
        )

        if buyer:
            create_notification(
                recipient=buyer,
                title=f"Payment Under Verification: {lot.lot_name}",
                message=(
                    f"Your {method_label} confirmation ({tx.transaction_id}) for ₹{tx.amount} "
                    f"was recorded and is awaiting administrator verification."
                ),
                category='payment',
                event_type='payment_submitted',
                target_url='/buyer-payments',
                event_key=f"buyer_tx_submitted:{tx.id}",
            )

        create_notifications_for_users(
            recipients=_active_admins(),
            title=f"New Payment Pending Verification: {lot.lot_name}",
            message=(
                f"{buyer_name} recorded ₹{tx.amount} via {method_label} "
                f"({tx.transaction_id}) for farmer {farmer.username}."
            ),
            category='admin',
            event_type='admin_payment_pending',
            target_url='/admin-payments',
            event_key=f"admin_payment_pending:{tx.id}",
        )
        return

    if not prev_state:
        return

    old_status = prev_state.get('status')
    if old_status != 'approved' and new_status == 'approved':
        create_notification(
            recipient=farmer,
            title=f"Payment Received & Verified: {lot.lot_name}",
            message=(
                f"Admin approved {method_label} payment {tx.transaction_id} (₹{tx.amount}) "
                f"from {buyer_name}. Settlement status is now Paid."
            ),
            category='payment',
            event_type='payment_verified',
            target_url='/farmer-payments',
            event_key=f"farmer_tx_approved:{tx.id}",
        )
        if buyer:
            create_notification(
                recipient=buyer,
                title=f"Payment Approved: {lot.lot_name}",
                message=(
                    f"Your payment confirmation {tx.transaction_id} (₹{tx.amount}) "
                    f"was verified by an administrator and marked Completed."
                ),
                category='payment',
                event_type='payment_verified',
                target_url='/buyer-payments',
                event_key=f"buyer_tx_approved:{tx.id}",
            )

    elif old_status != 'rejected' and new_status == 'rejected':
        remarks_note = f" Remarks: {saved_remarks}" if saved_remarks else ''
        create_notification(
            recipient=farmer,
            title=f"Payment Verification Rejected: {lot.lot_name}",
            message=(
                f"Admin rejected payment confirmation {tx.transaction_id} for '{lot.lot_name}'."
                f"{remarks_note}"
            ),
            category='payment',
            event_type='payment_rejected',
            target_url='/farmer-payments',
            event_key=f"farmer_tx_rejected:{tx.id}",
        )
        if buyer:
            create_notification(
                recipient=buyer,
                title=f"Payment Rejected — Resubmit Required: {lot.lot_name}",
                message=(
                    f"Payment confirmation {tx.transaction_id} was rejected.{remarks_note} "
                    f"Please submit a new confirmation in Buyer Payments."
                ),
                category='payment',
                event_type='payment_rejected',
                target_url='/buyer-payments',
                event_key=f"buyer_tx_rejected:{tx.id}",
            )


def handle_dryer_post_save(
    dryer_id: int,
    created: bool,
    prev_state: dict | None,
    saved_state: dict | None = None,
):
    """Notify admin on dryer registration and farmer owner on approval/rejection."""
    dryer = Dryer.objects.select_related('owner').filter(pk=dryer_id).first()
    if not dryer:
        return

    state = saved_state or {}
    new_status = state.get('status', dryer.status)
    saved_remarks = state.get('admin_remarks', dryer.admin_remarks)

    if created:
        create_notification(
            recipient=dryer.owner,
            title=f"Dryer Submitted: {dryer.dryer_name}",
            message=(
                f"Your dryer '{dryer.dryer_name}' ({dryer.dryer_type}, "
                f"{dryer.max_capacity_kg} kg/day) was submitted for admin approval."
            ),
            category='dryer',
            event_type='dryer_submitted',
            target_url='/dryers',
            event_key=f"dryer_submitted:{dryer.id}",
        )
        if new_status == 'pending':
            create_notifications_for_users(
                recipients=_active_admins(),
                title=f"New Dryer Registration: {dryer.dryer_name}",
                message=(
                    f"{dryer.owner.username} registered dryer '{dryer.dryer_name}' "
                    f"in {dryer.location} ({dryer.max_capacity_kg} kg/day) for review."
                ),
                category='admin',
                event_type='admin_dryer_pending',
                target_url='/admin-dryers',
                event_key=f"admin_dryer_pending:{dryer.id}",
            )
        return

    if not prev_state:
        return

    old_status = prev_state.get('status')
    if old_status != 'approved' and new_status == 'approved':
        create_notification(
            recipient=dryer.owner,
            title=f"Dryer Approved: {dryer.dryer_name}",
            message=(
                f"Your dryer '{dryer.dryer_name}' has been approved and is now listed "
                f"in Available Dryers for booking."
            ),
            category='dryer',
            event_type='dryer_approved',
            target_url='/dryers',
            event_key=f"dryer_approved:{dryer.id}",
        )
    elif old_status != 'rejected' and new_status == 'rejected':
        remarks = f" Remarks: {saved_remarks}" if saved_remarks else ''
        create_notification(
            recipient=dryer.owner,
            title=f"Dryer Registration Rejected: {dryer.dryer_name}",
            message=f"Your dryer '{dryer.dryer_name}' was rejected.{remarks}",
            category='dryer',
            event_type='dryer_rejected',
            target_url='/dryers',
            event_key=f"dryer_rejected:{dryer.id}",
        )


def handle_booking_post_save(
    booking_id: int,
    created: bool,
    prev_state: dict | None,
    saved_state: dict | None = None,
):
    """Notify dryer owners on booking requests/cancellations and requesters on status changes."""
    booking = (
        DryerBooking.objects.select_related('dryer', 'dryer__owner', 'farmer')
        .filter(pk=booking_id)
        .first()
    )
    if not booking:
        return

    state = saved_state or {}
    new_status = state.get('status', booking.status)
    saved_remarks = state.get('owner_remarks', booking.owner_remarks)

    if created:
        create_notification(
            recipient=booking.dryer.owner,
            title=f"New Dryer Booking Request: {booking.dryer.dryer_name}",
            message=(
                f"{booking.farmer.username} requested a drying slot on '{booking.dryer.dryer_name}' "
                f"for {booking.quantity_kg} kg on {booking.booking_date}."
            ),
            category='dryer',
            event_type='dryer_booking_requested',
            target_url='/dryers',
            event_key=f"owner_booking_req:{booking.id}",
        )
        return

    if not prev_state:
        return

    old_status = prev_state.get('status')
    remarks = f" Owner note: {saved_remarks}" if saved_remarks else ''

    if old_status != 'approved' and new_status == 'approved':
        create_notification(
            recipient=booking.farmer,
            title=f"Dryer Booking Approved: {booking.dryer.dryer_name}",
            message=(
                f"Your {booking.quantity_kg} kg booking on '{booking.dryer.dryer_name}' "
                f"for {booking.booking_date} was approved.{remarks}"
            ),
            category='dryer',
            event_type='dryer_booking_approved',
            target_url='/dryers',
            event_key=f"booking_approved:{booking.id}",
        )
    elif old_status != 'rejected' and new_status == 'rejected':
        create_notification(
            recipient=booking.farmer,
            title=f"Dryer Booking Rejected: {booking.dryer.dryer_name}",
            message=(
                f"Your {booking.quantity_kg} kg booking request on '{booking.dryer.dryer_name}' "
                f"for {booking.booking_date} was rejected.{remarks}"
            ),
            category='dryer',
            event_type='dryer_booking_rejected',
            target_url='/dryers',
            event_key=f"booking_rejected:{booking.id}",
        )
    elif old_status != 'completed' and new_status == 'completed':
        create_notification(
            recipient=booking.farmer,
            title=f"Dryer Booking Completed: {booking.dryer.dryer_name}",
            message=(
                f"Drying for your {booking.quantity_kg} kg batch at '{booking.dryer.dryer_name}' "
                f"is marked Completed.{remarks}"
            ),
            category='dryer',
            event_type='dryer_booking_completed',
            target_url='/dryers',
            event_key=f"booking_completed:{booking.id}",
        )
    elif old_status != 'cancelled' and new_status == 'cancelled':
        create_notification(
            recipient=booking.dryer.owner,
            title=f"Dryer Booking Cancelled: {booking.dryer.dryer_name}",
            message=(
                f"{booking.farmer.username} cancelled their {booking.quantity_kg} kg "
                f"booking on '{booking.dryer.dryer_name}' for {booking.booking_date}."
            ),
            category='dryer',
            event_type='dryer_booking_cancelled',
            target_url='/dryers',
            event_key=f"booking_cancelled:{booking.id}",
        )


def _known_periodic_keys(user, candidate_keys: list[str]) -> set[str]:
    if not candidate_keys:
        return set()
    existing = set(
        Notification.objects.filter(
            recipient=user,
            event_key__in=candidate_keys,
        ).values_list('event_key', flat=True)
    )
    dismissed = set(
        DismissedPeriodicEvent.objects.filter(
            recipient=user,
            event_key__in=candidate_keys,
        ).values_list('event_key', flat=True)
    )
    return existing | dismissed


def sync_buyer_ending_soon_notifications(user):
    """Idempotently alert a buyer about active auctions closing within 6 hours."""
    now = timezone.now()
    cutoff = now + timedelta(hours=AUCTION_ENDING_SOON_HOURS)
    ending_lots = list(
        Lot.objects.filter(
            status='approved',
            auction_end_time__isnull=False,
            auction_end_time__gt=now,
            auction_end_time__lte=cutoff,
        ).only('id', 'lot_name', 'auction_end_time', 'price_per_kg')
    )
    if not ending_lots:
        return

    keys = [f"buyer_ending_soon:{lot.id}" for lot in ending_lots]
    known = _known_periodic_keys(user, keys)
    missing_lots = [lot for lot in ending_lots if f"buyer_ending_soon:{lot.id}" not in known]
    if not missing_lots:
        return

    bid_lot_ids = set(
        Bid.objects.filter(
            buyer=user,
            lot_id__in=[lot.id for lot in missing_lots],
        ).values_list('lot_id', flat=True)
    )

    to_create = []
    for lot in missing_lots:
        remaining = lot.auction_end_time - now
        total_mins = max(1, int(remaining.total_seconds() // 60))
        if total_mins >= 60:
            hrs, mins = divmod(total_mins, 60)
            time_note = f"{hrs}h {mins}m"
        else:
            time_note = f"{total_mins} min"

        if lot.id in bid_lot_ids:
            title = f"Auction Ending Soon (Active Bid): {lot.lot_name}"
            msg = f"'{lot.lot_name}' closes in ~{time_note}. Check your bid position in Browse Lots."
        else:
            title = f"Auction Ending Soon: {lot.lot_name}"
            msg = f"'{lot.lot_name}' closes in ~{time_note}. Place a bid before bidding ends."

        to_create.append(
            Notification(
                recipient=user,
                title=title[:160],
                message=msg,
                category='auction',
                event_type='auction_ending_soon',
                target_url='/browse-lots',
                event_key=f"buyer_ending_soon:{lot.id}",
            )
        )
    Notification.objects.bulk_create(to_create, ignore_conflicts=True)


def sync_admin_pending_notifications(user):
    """Idempotently alert an admin about overdue auctions and daily pending approval backlogs."""
    now = timezone.now()
    today_key = f"admin_pending_digest:{timezone.localdate().isoformat()}"

    overdue_lots = list(
        Lot.objects.filter(
            status='approved',
            auction_end_time__isnull=False,
            auction_end_time__lte=now,
        ).only('id', 'lot_name', 'auction_end_time')
    )
    overdue_keys = [f"admin_overdue_auction:{lot.id}" for lot in overdue_lots]

    pending_lots = Lot.objects.filter(status='pending').count()
    pending_dryers = Dryer.objects.filter(status='pending').count()
    pending_payments = PaymentTransaction.objects.filter(status='pending_verification').count()

    has_digest_backlog = (pending_lots + pending_dryers + pending_payments) > 0
    candidate_keys = list(overdue_keys)
    if has_digest_backlog:
        candidate_keys.append(today_key)

    if not candidate_keys:
        return

    known = _known_periodic_keys(user, candidate_keys)
    to_create = []

    for lot in overdue_lots:
        ekey = f"admin_overdue_auction:{lot.id}"
        if ekey not in known:
            to_create.append(
                Notification(
                    recipient=user,
                    title=f"Action Needed: Auction Ready to Close ({lot.lot_name})"[:160],
                    message=(
                        f"Auction time expired for '{lot.lot_name}'. Open Admin Panel "
                        f"to finalize and assign the winning buyer."
                    ),
                    category='admin',
                    event_type='admin_overdue_auction',
                    target_url='/admin-dashboard',
                    event_key=ekey,
                )
            )

    if has_digest_backlog and today_key not in known:
        parts = []
        if pending_lots:
            parts.append(f"{pending_lots} lot approval(s)")
        if pending_dryers:
            parts.append(f"{pending_dryers} dryer registration(s)")
        if pending_payments:
            parts.append(f"{pending_payments} payment verification(s)")

        if pending_payments and not pending_lots and not pending_dryers:
            target = '/admin-payments'
        elif pending_dryers and not pending_lots and not pending_payments:
            target = '/admin-dryers'
        else:
            target = '/admin-dashboard'

        to_create.append(
            Notification(
                recipient=user,
                title="Important Pending Admin Actions"[:160],
                message=f"Pending review items: {', '.join(parts)}.",
                category='admin',
                event_type='admin_pending_actions',
                target_url=target,
                event_key=today_key,
            )
        )

    if to_create:
        Notification.objects.bulk_create(to_create, ignore_conflicts=True)


def sync_periodic_notifications_for_user(user):
    """Run lightweight, deduplicated role-aware periodic checks on notification fetches."""
    role = _user_role(user)
    if role == 'buyer':
        sync_buyer_ending_soon_notifications(user)
    elif role == 'admin':
        sync_admin_pending_notifications(user)
