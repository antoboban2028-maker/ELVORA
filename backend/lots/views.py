from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Q, Max, F
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from ml.inference import (
    ModelNotTrainedError,
    get_grading_model_status,
    get_price_model_status,
    predict_cardamom_grade,
    predict_cardamom_price,
)
from ml.train_price_model import train_price_model

from .models import Lot, Bid
from .serializers import LotSerializer, BidSerializer


def _finalize_locked_lot(locked_lot):
    """Close an approved lot inside an active transaction, assigning winner if bids exist."""
    top_bid = (
        Bid.objects.filter(lot=locked_lot)
        .select_related('buyer')
        .order_by('-amount', '-created_at')
        .first()
    )
    now = timezone.now()
    if top_bid:
        locked_lot.status = 'sold'
        locked_lot.winner = top_bid.buyer
        locked_lot.winning_bid = top_bid.amount
        locked_lot.payment_status = 'pending_payment'
    else:
        locked_lot.status = 'unsold'
        locked_lot.winner = None
        locked_lot.winning_bid = None
        locked_lot.payment_status = 'not_applicable'
    locked_lot.closed_at = now
    locked_lot.save(
        update_fields=[
            'status',
            'winner',
            'winning_bid',
            'payment_status',
            'closed_at',
        ]
    )
    return locked_lot


def finalize_lot(lot_id):
    with transaction.atomic():
        locked_lot = Lot.objects.select_for_update().get(pk=lot_id)
        if locked_lot.status != 'approved':
            return locked_lot
        return _finalize_locked_lot(locked_lot)


def finalize_expired_auctions():
    now = timezone.now()
    expired_ids = list(
        Lot.objects.filter(
            status='approved',
            auction_end_time__isnull=False,
            auction_end_time__lte=now,
        ).values_list('id', flat=True)
    )
    for lot_id in expired_ids:
        finalize_lot(lot_id)


class LotCreateView(generics.CreateAPIView):
    serializer_class = LotSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def perform_create(self, serializer):
        profile = getattr(self.request.user, 'profile', None)
        if not self.request.user.is_superuser and (not profile or profile.role != 'farmer'):
            raise PermissionDenied("Only farmer accounts can submit cardamom lots.")
        serializer.save(farmer=self.request.user)


class MyLotsView(generics.ListAPIView):
    serializer_class = LotSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        finalize_expired_auctions()
        return (
            Lot.objects.filter(farmer=self.request.user)
            .select_related('farmer', 'winner', 'winner__profile')
            .prefetch_related('bids__buyer')
            .order_by('-created_at')
        )


class LotDetailManageView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, pk):
        finalize_expired_auctions()
        lot = get_object_or_404(
            Lot.objects.select_related('farmer', 'winner', 'winner__profile')
            .prefetch_related('bids__buyer'),
            pk=pk,
        )
        if lot.status in ('pending', 'rejected'):
            if lot.farmer_id != request.user.id and not request.user.is_superuser:
                return Response(
                    {"error": "You do not have permission to view this lot."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        lot_data = LotSerializer(lot, context={'request': request}).data
        bids_data = BidSerializer(
            lot.bids.select_related('buyer').all(), many=True
        ).data
        lot_data['bids'] = bids_data
        return Response(lot_data)

    def _update_lot(self, request, pk, partial):
        lot = get_object_or_404(Lot, pk=pk)
        if lot.farmer_id != request.user.id:
            return Response(
                {"error": "You can only edit your own cardamom lots."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if lot.status != 'pending':
            return Response(
                {"error": "Only pending lots can be edited."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = LotSerializer(
            lot, data=request.data, partial=partial, context={'request': request}
        )
        if serializer.is_valid():
            serializer.save()
            return Response({
                "message": "Lot updated successfully.",
                "lot": serializer.data,
            })
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def patch(self, request, pk):
        return self._update_lot(request, pk, partial=True)

    def put(self, request, pk):
        return self._update_lot(request, pk, partial=False)

    def delete(self, request, pk):
        lot = get_object_or_404(Lot, pk=pk)
        if lot.farmer_id != request.user.id:
            return Response(
                {"error": "You can only delete your own cardamom lots."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if lot.status != 'pending':
            return Response(
                {"error": "Only pending lots can be deleted."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        lot_name = lot.lot_name
        lot.delete()
        return Response({"message": f"Lot '{lot_name}' deleted successfully."})


class BrowseLotsView(generics.ListAPIView):
    serializer_class = LotSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        finalize_expired_auctions()
        now = timezone.now()
        queryset = (
            Lot.objects.filter(status='approved')
            .filter(Q(auction_end_time__isnull=True) | Q(auction_end_time__gt=now))
            .select_related('farmer', 'winner')
            .prefetch_related('bids__buyer')
            .annotate(
                effective_price=Coalesce(Max('bids__amount'), F('price_per_kg'))
            )
        )

        params = self.request.query_params
        search = params.get('search', '').strip()
        grade = params.get('grade', '').strip()
        location = params.get('location', '').strip()
        min_price = params.get('min_price', '').strip()
        max_price = params.get('max_price', '').strip()
        sort = params.get('sort', 'newest').strip()

        if search:
            queryset = queryset.filter(
                Q(lot_name__icontains=search)
                | Q(farmer__username__icontains=search)
                | Q(location__icontains=search)
                | Q(grade__icontains=search)
            )

        if grade:
            queryset = queryset.filter(grade__icontains=grade)

        if location:
            queryset = queryset.filter(location__icontains=location)

        if min_price:
            try:
                queryset = queryset.filter(effective_price__gte=Decimal(min_price))
            except (InvalidOperation, ValueError):
                pass

        if max_price:
            try:
                queryset = queryset.filter(effective_price__lte=Decimal(max_price))
            except (InvalidOperation, ValueError):
                pass

        if sort == 'price_asc':
            return queryset.order_by('effective_price', '-created_at')
        if sort == 'price_desc':
            return queryset.order_by('-effective_price', '-created_at')
        return queryset.order_by('-created_at')


class LotBidsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        finalize_expired_auctions()
        lot = get_object_or_404(Lot.objects.select_related('farmer', 'winner'), pk=pk)
        if lot.status in ('pending', 'rejected'):
            if lot.farmer_id != request.user.id and not request.user.is_superuser:
                return Response(
                    {"error": "You do not have permission to view bids for this lot."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        bids = lot.bids.select_related('buyer').order_by('-amount', '-created_at')
        top_bid = bids.first()
        user_top = bids.filter(buyer=request.user).first()
        user_bid_status = None
        if user_top:
            if lot.status == 'sold':
                user_bid_status = 'won' if lot.winner_id == request.user.id else 'lost'
            elif lot.status == 'unsold':
                user_bid_status = 'lost'
            else:
                user_bid_status = (
                    'leading' if top_bid and top_bid.buyer_id == request.user.id else 'outbid'
                )

        return Response({
            "lot_id": lot.id,
            "lot_name": lot.lot_name,
            "status": lot.status,
            "auction_end_time": lot.auction_end_time,
            "winner_username": lot.winner.username if lot.winner else None,
            "winning_bid": str(lot.winning_bid) if lot.winning_bid is not None else None,
            "payment_status": lot.payment_status,
            "payment_status_display": lot.get_payment_status_display(),
            "price_per_kg": str(lot.price_per_kg),
            "highest_bid": str(lot.winning_bid or (top_bid.amount if top_bid else None))
            if (lot.winning_bid is not None or top_bid)
            else None,
            "highest_bidder": lot.winner.username
            if lot.winner
            else (top_bid.buyer.username if top_bid else None),
            "bid_count": bids.count(),
            "user_bid_status": user_bid_status,
            "bids": BidSerializer(bids, many=True).data,
        })


class PlaceBidView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        lot = get_object_or_404(Lot, pk=pk)

        if lot.farmer_id == request.user.id:
            return Response(
                {"error": "Farmers cannot bid on their own lots."},
                status=status.HTTP_403_FORBIDDEN,
            )

        profile = getattr(request.user, 'profile', None)
        if not profile or profile.role != 'buyer':
            return Response(
                {"error": "Only buyer accounts can place bids."},
                status=status.HTTP_403_FORBIDDEN,
            )

        raw_amount = request.data.get('amount')
        if raw_amount is None or str(raw_amount).strip() == '':
            return Response(
                {"error": "Bid amount is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            amount = Decimal(str(raw_amount)).quantize(Decimal('0.01'))
        except (InvalidOperation, ValueError):
            return Response(
                {"error": "Please enter a valid numeric bid amount."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if amount <= 0:
            return Response(
                {"error": "Bid amount must be greater than zero."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            locked_lot = Lot.objects.select_for_update().get(pk=lot.pk)

            if (
                locked_lot.status == 'approved'
                and locked_lot.auction_end_time is not None
                and timezone.now() >= locked_lot.auction_end_time
            ):
                _finalize_locked_lot(locked_lot)
                return Response(
                    {"error": "Auction has ended. Bidding is now closed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if locked_lot.status == 'sold':
                return Response(
                    {"error": "This lot is already sold and bidding is closed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if locked_lot.status == 'unsold':
                return Response(
                    {"error": "This auction has closed with no bids."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if locked_lot.status != 'approved':
                return Response(
                    {"error": "Bidding is only available on active approved lots."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            top_bid = (
                Bid.objects.filter(lot=locked_lot)
                .order_by('-amount', '-created_at')
                .first()
            )

            if top_bid:
                if amount <= top_bid.amount:
                    return Response(
                        {
                            "error": f"Bid must be higher than the current highest bid (₹{top_bid.amount}/kg)."
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            else:
                if amount < locked_lot.price_per_kg:
                    return Response(
                        {
                            "error": f"Opening bid must be at least the expected price (₹{locked_lot.price_per_kg}/kg)."
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            bid = Bid.objects.create(
                lot=locked_lot,
                buyer=request.user,
                amount=amount,
            )

        bids = locked_lot.bids.select_related('buyer').order_by('-amount', '-created_at')
        return Response(
            {
                "message": f"Bid of ₹{bid.amount}/kg placed successfully!",
                "bid": BidSerializer(bid).data,
                "highest_bid": str(bid.amount),
                "highest_bidder": request.user.username,
                "bid_count": bids.count(),
                "user_bid_status": "leading",
                "user_highest_bid": str(bid.amount),
                "bids": BidSerializer(bids, many=True).data,
            },
            status=status.HTTP_201_CREATED,
        )


class MyBidsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        finalize_expired_auctions()
        bids = (
            Bid.objects.filter(buyer=request.user)
            .select_related('lot', 'lot__farmer', 'lot__winner')
            .order_by('-created_at')
        )

        data = []
        for bid in bids:
            top_bid = bid.lot.bids.select_related('buyer').order_by('-amount', '-created_at').first()
            user_is_leading = bool(top_bid and top_bid.buyer_id == request.user.id)

            if bid.lot.status == 'sold':
                if bid.lot.winner_id == request.user.id and top_bid and top_bid.id == bid.id:
                    bid_status = "won"
                elif bid.lot.winner_id == request.user.id:
                    bid_status = "superseded"
                else:
                    bid_status = "lost"
            elif bid.lot.status == 'unsold':
                bid_status = "lost"
            elif top_bid and top_bid.id == bid.id:
                bid_status = "leading"
            elif user_is_leading:
                bid_status = "superseded"
            else:
                bid_status = "outbid"

            image_url = None
            if bid.lot.image:
                image_url = request.build_absolute_uri(bid.lot.image.url)

            data.append({
                "id": bid.id,
                "lot": bid.lot.id,
                "lot_name": bid.lot.lot_name,
                "lot_status": bid.lot.status,
                "lot_auction_end_time": bid.lot.auction_end_time,
                "lot_winner_username": bid.lot.winner.username if bid.lot.winner else None,
                "lot_winning_bid": str(bid.lot.winning_bid) if bid.lot.winning_bid is not None else None,
                "lot_payment_status": bid.lot.payment_status,
                "lot_payment_status_display": bid.lot.get_payment_status_display(),
                "lot_closed_at": bid.lot.closed_at,
                "lot_image": image_url,
                "lot_quantity": str(bid.lot.quantity),
                "lot_price_per_kg": str(bid.lot.price_per_kg),
                "lot_location": bid.lot.location,
                "lot_grade": bid.lot.grade,
                "lot_moisture": str(bid.lot.moisture),
                "lot_harvest_date": str(bid.lot.harvest_date),
                "lot_bid_count": bid.lot.bids.count(),
                "farmer_username": bid.lot.farmer.username,
                "amount": str(bid.amount),
                "highest_bid": str(bid.lot.winning_bid or (top_bid.amount if top_bid else bid.amount)),
                "highest_bidder": bid.lot.winner.username
                if bid.lot.winner
                else (top_bid.buyer.username if top_bid else request.user.username),
                "is_highest_bid": bool(top_bid and top_bid.id == bid.id),
                "user_is_leading": user_is_leading,
                "bid_status": bid_status,
                "created_at": bid.created_at,
            })

        return Response(data)


class BuyerAuctionResultsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        finalize_expired_auctions()
        profile = getattr(request.user, 'profile', None)
        if not request.user.is_superuser and (not profile or profile.role != 'buyer'):
            return Response(
                {"error": "Only buyer accounts can view buyer auction results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        won_lots = (
            Lot.objects.filter(status='sold', winner=request.user)
            .select_related('farmer', 'winner', 'winner__profile')
            .prefetch_related('bids__buyer')
            .order_by('-closed_at', '-created_at')
        )

        unsuccessful_lots = (
            Lot.objects.filter(status__in=['sold', 'unsold'], bids__buyer=request.user)
            .exclude(winner=request.user)
            .select_related('farmer', 'winner')
            .prefetch_related('bids__buyer')
            .distinct()
            .order_by('-closed_at', '-created_at')
        )

        return Response({
            "won_auctions": LotSerializer(
                won_lots, many=True, context={'request': request}
            ).data,
            "unsuccessful_auctions": LotSerializer(
                unsuccessful_lots, many=True, context={'request': request}
            ).data,
        })


class RecentAuctionActivityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        finalize_expired_auctions()
        bids = (
            Bid.objects.filter(lot__status__in=['approved', 'sold'])
            .select_related('lot', 'lot__farmer', 'buyer')
            .order_by('-created_at')[:12]
        )

        activity = []
        for bid in bids:
            top_bid = bid.lot.bids.order_by('-amount', '-created_at').first()
            activity.append({
                "id": bid.id,
                "lot": bid.lot.id,
                "lot_name": bid.lot.lot_name,
                "lot_status": bid.lot.status,
                "lot_location": bid.lot.location,
                "lot_grade": bid.lot.grade,
                "farmer_username": bid.lot.farmer.username,
                "buyer_username": bid.buyer.username,
                "amount": str(bid.amount),
                "highest_bid": str(top_bid.amount) if top_bid else str(bid.amount),
                "is_highest_bid": bool(top_bid and top_bid.id == bid.id),
                "is_my_bid": bid.buyer_id == request.user.id,
                "created_at": bid.created_at,
            })

        return Response(activity)


# Admin: View all lots
class AdminLotsView(generics.ListAPIView):
    serializer_class = LotSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        finalize_expired_auctions()
        return (
            Lot.objects.all()
            .select_related('farmer', 'winner', 'winner__profile')
            .prefetch_related('bids__buyer')
            .order_by('-created_at')
        )


# Admin: Approve or reject a lot
class AdminLotActionView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk, action):
        finalize_expired_auctions()
        lot = get_object_or_404(Lot, pk=pk)

        if action not in ['approve', 'reject']:
            return Response(
                {"error": "Invalid action"},
                status=status.HTTP_400_BAD_REQUEST
            )

        if lot.status == 'sold':
            return Response(
                {"error": "Cannot modify a lot that has already been sold."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if action == 'approve':
            raw_end_time = request.data.get('auction_end_time')
            raw_duration_hours = request.data.get('duration_hours')

            if raw_end_time:
                parsed_end = parse_datetime(str(raw_end_time))
                if parsed_end is None:
                    return Response(
                        {"error": "Invalid auction end date/time format."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if timezone.is_naive(parsed_end):
                    parsed_end = timezone.make_aware(
                        parsed_end, timezone.get_current_timezone()
                    )
                if parsed_end <= timezone.now():
                    return Response(
                        {"error": "Auction end date and time must be in the future."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                lot.auction_end_time = parsed_end
            elif raw_duration_hours not in (None, ''):
                try:
                    hours = float(raw_duration_hours)
                    if hours <= 0:
                        raise ValueError()
                except (TypeError, ValueError):
                    return Response(
                        {"error": "Duration hours must be a positive number."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                lot.auction_end_time = timezone.now() + timedelta(hours=hours)
            elif not lot.auction_end_time or lot.auction_end_time <= timezone.now():
                lot.auction_end_time = timezone.now() + timedelta(days=3)

            lot.status = 'approved'
            lot.winner = None
            lot.winning_bid = None
            lot.payment_status = 'not_applicable'
            lot.closed_at = None
            lot.save(
                update_fields=[
                    'status',
                    'auction_end_time',
                    'winner',
                    'winning_bid',
                    'payment_status',
                    'closed_at',
                ]
            )
            message = "Lot approved and auction scheduled successfully"
        else:
            lot.status = 'rejected'
            lot.save(update_fields=['status'])
            message = "Lot rejected successfully"

        return Response({
            "message": message,
            "lot": LotSerializer(lot, context={'request': request}).data
        })


class AdminCloseAuctionView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        finalize_expired_auctions()
        lot = get_object_or_404(Lot, pk=pk)

        if lot.status != 'approved':
            return Response(
                {"error": "Only active approved auctions can be closed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            locked_lot = Lot.objects.select_for_update().get(pk=lot.pk)
            if locked_lot.status != 'approved':
                return Response(
                    {"error": "Auction has already been closed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            locked_lot.auction_end_time = timezone.now()
            locked_lot.save(update_fields=['auction_end_time'])
            closed_lot = _finalize_locked_lot(locked_lot)

        msg = (
            f"Auction closed! Sold to {closed_lot.winner.username} at ₹{closed_lot.winning_bid}/kg (Pending Payment)."
            if closed_lot.status == 'sold'
            else "Auction closed with no bids (marked Unsold)."
        )
        return Response({
            "message": msg,
            "lot": LotSerializer(closed_lot, context={'request': request}).data,
        })


class AICardamomGradeView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        return Response(get_grading_model_status())

    def post(self, request):
        image_file = request.FILES.get('image')
        if not image_file:
            return Response(
                {"error": "Please upload a cardamom image to classify."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = predict_cardamom_grade(image_file)
            return Response(result, status=status.HTTP_200_OK)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except ModelNotTrainedError as exc:
            status_payload = get_grading_model_status()
            status_payload["error"] = str(exc)
            return Response(
                status_payload,
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class PricePredictionView(APIView):
    permission_classes = [IsAuthenticated]

    def _build_historical_summary(self):
        lots = list(
            Lot.objects.select_related('farmer')
            .prefetch_related('bids')
            .order_by('-created_at')
        )
        bids = list(Bid.objects.select_related('lot').order_by('-created_at'))

        prices = [float(l.price_per_kg) for l in lots]
        bid_amounts = [float(b.amount) for b in bids]

        historical_records = []
        for l in lots:
            top_bid = l.bids.order_by('-amount', '-created_at').first()
            historical_records.append({
                "id": l.id,
                "lot_name": l.lot_name,
                "grade": l.grade or "Unspecified",
                "location": l.location or "Unspecified",
                "quantity": float(l.quantity),
                "moisture": float(l.moisture),
                "price_per_kg": float(l.price_per_kg),
                "highest_bid": float(top_bid.amount) if top_bid else None,
                "winning_bid": float(l.winning_bid) if l.winning_bid is not None else None,
                "status": l.status,
                "harvest_date": str(l.harvest_date),
            })

        return {
            "sample_lots_count": len(lots),
            "sample_bids_count": len(bids),
            "avg_expected_price": round(sum(prices) / len(prices), 2) if prices else None,
            "min_expected_price": round(min(prices), 2) if prices else None,
            "max_expected_price": round(max(prices), 2) if prices else None,
            "avg_bid_price": round(sum(bid_amounts) / len(bid_amounts), 2) if bid_amounts else None,
            "highest_bid_recorded": round(max(bid_amounts), 2) if bid_amounts else None,
            "historical_records": historical_records,
        }

    def get(self, request):
        summary = self._build_historical_summary()
        model_status = get_price_model_status()
        return Response({
            **model_status,
            **summary,
        })

    def post(self, request):
        summary = self._build_historical_summary()

        raw_moisture = request.data.get('moisture')
        raw_quantity = request.data.get('quantity')
        raw_expected = request.data.get('expected_price_per_kg')
        raw_month = request.data.get('harvest_month')
        raw_bid_count = request.data.get('bid_count')
        target_grade = str(request.data.get('grade', '')).strip()
        target_location = str(request.data.get('location', '')).strip()

        try:
            target_moisture = float(raw_moisture)
        except (TypeError, ValueError):
            return Response(
                {"error": "Moisture (%) must be a valid number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            target_quantity = float(raw_quantity)
        except (TypeError, ValueError):
            return Response(
                {"error": "Quantity (kg) must be a valid number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target_moisture < 0 or target_moisture > 100:
            return Response(
                {"error": "Moisture must be between 0 and 100%."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if target_quantity <= 0:
            return Response(
                {"error": "Quantity must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if raw_expected not in (None, ''):
            try:
                expected_price = float(raw_expected)
                if expected_price <= 0:
                    raise ValueError()
            except (TypeError, ValueError):
                return Response(
                    {"error": "Expected price per kg must be greater than 0."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            expected_price = summary["avg_expected_price"] or 2500.0

        harvest_month = 1
        if raw_month not in (None, ''):
            try:
                harvest_month = int(raw_month)
                if not 1 <= harvest_month <= 12:
                    raise ValueError()
            except (TypeError, ValueError):
                return Response(
                    {"error": "Harvest month must be an integer between 1 and 12."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        bid_count = 0
        if raw_bid_count not in (None, ''):
            try:
                bid_count = int(raw_bid_count)
                if bid_count < 0:
                    raise ValueError()
            except (TypeError, ValueError):
                return Response(
                    {"error": "Bid count must be a non-negative integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        try:
            prediction = predict_cardamom_price({
                "moisture": target_moisture,
                "quantity": target_quantity,
                "expected_price_per_kg": expected_price,
                "harvest_month": harvest_month,
                "bid_count": bid_count,
                "grade": target_grade,
                "location": target_location,
            })
            return Response({
                **prediction,
                **summary,
            }, status=status.HTTP_200_OK)
        except ModelNotTrainedError as exc:
            model_status = get_price_model_status()
            model_status["error"] = str(exc)
            return Response({
                **model_status,
                **summary,
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class AdminTrainPriceModelView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        try:
            result = train_price_model()
            return Response({
                "message": "Random Forest price prediction model trained and evaluated successfully.",
                **result["metadata"],
            }, status=status.HTTP_200_OK)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
