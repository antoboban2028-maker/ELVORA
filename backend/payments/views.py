from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from lots.models import Bid, Lot

from .models import PaymentTransaction, generate_unique_transaction_id
from .serializers import (
    AdminVerifyPaymentSerializer,
    PaymentSubmissionSerializer,
    PaymentTransactionSerializer,
    serialize_sold_lot_summary,
)


def _get_role(user) -> str:
    if user.is_superuser:
        return 'admin'
    profile = getattr(user, 'profile', None)
    return profile.role if profile else ''


def _require_role(user, allowed_roles: tuple[str, ...], message: str):
    if _get_role(user) not in allowed_roles:
        raise PermissionDenied(message)


class BuyerPaymentsOverviewView(APIView):
    """Return all won lots requiring or tracking payment and buyer's transaction history."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        _require_role(
            request.user,
            ('buyer',),
            "Only buyer accounts can access buyer payments.",
        )

        won_lots = list(
            Lot.objects.filter(status='sold', winner=request.user)
            .select_related('farmer', 'farmer__profile', 'winner', 'winner__profile')
            .prefetch_related('payment_transactions')
            .order_by('-closed_at', '-created_at')
        )

        lot_summaries = [serialize_sold_lot_summary(lot, request=request) for lot in won_lots]
        transactions = list(
            PaymentTransaction.objects.filter(lot__winner=request.user)
            .select_related(
                'lot',
                'lot__farmer',
                'lot__farmer__profile',
                'lot__winner',
                'lot__winner__profile',
                'verified_by',
                'winning_bid_record',
            )
            .order_by('-created_at')
        )

        total_paid = sum(
            (t.amount for t in transactions if t.status == 'approved'),
            Decimal('0.00'),
        )
        total_pending_verification = sum(
            (t.amount for t in transactions if t.status == 'pending_verification'),
            Decimal('0.00'),
        )
        total_awaiting_submission = sum(
            (Decimal(row['total_payable']) for row in lot_summaries if row['can_submit_payment']),
            Decimal('0.00'),
        )

        return Response({
            'summary': {
                'won_lots_count': len(lot_summaries),
                'awaiting_submission_count': sum(1 for row in lot_summaries if row['can_submit_payment']),
                'pending_verification_count': sum(1 for t in transactions if t.status == 'pending_verification'),
                'completed_count': sum(1 for t in transactions if t.status == 'approved'),
                'total_paid_amount': str(total_paid.quantize(Decimal('0.01'))),
                'total_pending_amount': str(
                    (total_pending_verification + total_awaiting_submission).quantize(Decimal('0.01'))
                ),
            },
            'won_lots': lot_summaries,
            'transactions': PaymentTransactionSerializer(
                transactions,
                many=True,
                context={'request': request},
            ).data,
        })


class BuyerSubmitPaymentView(APIView):
    """Submit a simulated/manual payment confirmation for a won auction lot."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        _require_role(
            request.user,
            ('buyer',),
            "Only buyer accounts can submit auction payments.",
        )

        serializer = PaymentSubmissionSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        lot_id = serializer.validated_data['lot_id']
        payment_method = serializer.validated_data['payment_method']
        payer_reference = serializer.validated_data['payer_reference']

        try:
            with transaction.atomic():
                lot = (
                    Lot.objects.select_for_update()
                    .select_related('farmer', 'winner')
                    .filter(pk=lot_id)
                    .first()
                )
                if not lot:
                    return Response(
                        {'error': 'Auction lot not found.'},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                if lot.status != 'sold':
                    return Response(
                        {'error': 'Payment can only be submitted for closed sold auctions.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if lot.winner_id != request.user.id:
                    return Response(
                        {'error': 'Only the winning buyer for this auction can submit payment.'},
                        status=status.HTTP_403_FORBIDDEN,
                    )

                if lot.winning_bid is None or lot.quantity <= 0:
                    return Response(
                        {'error': 'Winning bid or lot quantity is invalid.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if (
                    lot.payment_status == 'paid'
                    or PaymentTransaction.objects.filter(
                        lot=lot,
                        status__in=['pending_verification', 'approved'],
                    ).exists()
                ):
                    return Response(
                        {
                            'error': (
                                'A payment for this auction is already pending verification or completed. '
                                'Duplicate payments are not permitted.'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                winning_bid_obj = (
                    Bid.objects.filter(
                        lot=lot,
                        buyer=lot.winner,
                        amount=lot.winning_bid,
                    )
                    .order_by('-created_at')
                    .first()
                )

                amount = (lot.winning_bid * lot.quantity).quantize(Decimal('0.01'))

                txn_id = generate_unique_transaction_id()
                while PaymentTransaction.objects.filter(transaction_id=txn_id).exists():
                    txn_id = generate_unique_transaction_id()

                tx = PaymentTransaction.objects.create(
                    transaction_id=txn_id,
                    lot=lot,
                    winning_bid_record=winning_bid_obj,
                    amount=amount,
                    payment_method=payment_method,
                    payer_reference=payer_reference or f"Simulated {dict(PaymentTransaction.PAYMENT_METHOD_CHOICES)[payment_method]} Confirmation",
                    is_simulated_confirmation=True,
                    status='pending_verification',
                )

                lot.payment_status = 'under_verification'
                lot.save(update_fields=['payment_status'])
        except IntegrityError:
            return Response(
                {
                    'error': (
                        'Duplicate payment detected for this auction. '
                        'Only one active or completed payment is allowed per lot.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                'message': (
                    f"Simulated {tx.get_payment_method_display()} payment confirmation recorded "
                    f"(Transaction ID: {tx.transaction_id}). Awaiting administrator verification."
                ),
                'transaction': PaymentTransactionSerializer(
                    tx,
                    context={'request': request},
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FarmerPaymentHistoryView(APIView):
    """Return sold lots and payment history for the authenticated farmer."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        _require_role(
            request.user,
            ('farmer',),
            "Only farmer accounts can access farmer payment history.",
        )

        sold_lots = list(
            Lot.objects.filter(status='sold', farmer=request.user)
            .select_related('farmer', 'farmer__profile', 'winner', 'winner__profile')
            .prefetch_related('payment_transactions')
            .order_by('-closed_at', '-created_at')
        )
        sold_summaries = [serialize_sold_lot_summary(lot, request=request) for lot in sold_lots]

        transactions = list(
            PaymentTransaction.objects.filter(lot__farmer=request.user)
            .select_related(
                'lot',
                'lot__farmer',
                'lot__farmer__profile',
                'lot__winner',
                'lot__winner__profile',
                'verified_by',
                'winning_bid_record',
            )
            .order_by('-created_at')
        )

        completed_amount = sum(
            (Decimal(row['total_payable']) for row in sold_summaries if row['lot_payment_status'] == 'paid'),
            Decimal('0.00'),
        )
        pending_amount = sum(
            (
                Decimal(row['total_payable'])
                for row in sold_summaries
                if row['lot_payment_status'] != 'paid'
            ),
            Decimal('0.00'),
        )

        return Response({
            'summary': {
                'sold_lots_count': len(sold_summaries),
                'completed_count': sum(1 for row in sold_summaries if row['lot_payment_status'] == 'paid'),
                'pending_count': sum(1 for row in sold_summaries if row['lot_payment_status'] != 'paid'),
                'completed_amount': str(completed_amount.quantize(Decimal('0.01'))),
                'pending_amount': str(pending_amount.quantize(Decimal('0.01'))),
            },
            'sold_lots': sold_summaries,
            'transactions': PaymentTransactionSerializer(
                transactions,
                many=True,
                context={'request': request},
            ).data,
        })


class PaymentTransactionDetailView(APIView):
    """Retrieve a single payment transaction strictly for the winning buyer, farmer owner, or admin."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        tx = get_object_or_404(
            PaymentTransaction.objects.select_related(
                'lot',
                'lot__farmer',
                'lot__farmer__profile',
                'lot__winner',
                'lot__winner__profile',
                'verified_by',
                'winning_bid_record',
            ),
            pk=pk,
        )

        if (
            not request.user.is_superuser
            and tx.lot.winner_id != request.user.id
            and tx.lot.farmer_id != request.user.id
        ):
            return Response(
                {'error': 'You do not have permission to view this payment transaction.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            PaymentTransactionSerializer(tx, context={'request': request}).data
        )


class AdminPaymentsListView(APIView):
    """Admin: list, search, filter transactions and report completed/pending payment totals."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        base_txs = list(
            PaymentTransaction.objects.select_related(
                'lot',
                'lot__farmer',
                'lot__farmer__profile',
                'lot__winner',
                'lot__winner__profile',
                'verified_by',
                'winning_bid_record',
            ).order_by('-created_at')
        )

        awaiting_lots = list(
            Lot.objects.filter(
                status='sold',
                payment_status__in=['pending_payment', 'payment_rejected'],
            )
            .select_related('farmer', 'farmer__profile', 'winner', 'winner__profile')
            .prefetch_related('payment_transactions')
            .order_by('-closed_at', '-created_at')
        )

        total_completed = sum(
            (t.amount for t in base_txs if t.status == 'approved'),
            Decimal('0.00'),
        )
        total_pending_verification = sum(
            (t.amount for t in base_txs if t.status == 'pending_verification'),
            Decimal('0.00'),
        )
        total_awaiting_buyer = sum(
            ((l.winning_bid * l.quantity).quantize(Decimal('0.01')) for l in awaiting_lots if l.winning_bid is not None),
            Decimal('0.00'),
        )
        total_rejected = sum(
            (t.amount for t in base_txs if t.status == 'rejected'),
            Decimal('0.00'),
        )

        # Apply query filters to displayed transactions
        qs = PaymentTransaction.objects.select_related(
            'lot',
            'lot__farmer',
            'lot__farmer__profile',
            'lot__winner',
            'lot__winner__profile',
            'verified_by',
            'winning_bid_record',
        ).order_by('-created_at')

        params = request.query_params
        status_filter = params.get('status', '').strip().lower()
        method_filter = params.get('payment_method', '').strip().lower()
        buyer_filter = params.get('buyer', '').strip()
        farmer_filter = params.get('farmer', '').strip()
        start_date = params.get('start_date', '').strip()
        end_date = params.get('end_date', '').strip()
        search = params.get('search', '').strip()

        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        if method_filter and method_filter != 'all':
            qs = qs.filter(payment_method=method_filter)
        if buyer_filter:
            qs = qs.filter(lot__winner__username__icontains=buyer_filter)
        if farmer_filter:
            qs = qs.filter(lot__farmer__username__icontains=farmer_filter)
        if start_date:
            parsed_start = parse_date(start_date)
            if parsed_start:
                qs = qs.filter(created_at__date__gte=parsed_start)
        if end_date:
            parsed_end = parse_date(end_date)
            if parsed_end:
                qs = qs.filter(created_at__date__lte=parsed_end)
        if search:
            qs = qs.filter(
                Q(transaction_id__icontains=search)
                | Q(lot__lot_name__icontains=search)
                | Q(lot__winner__username__icontains=search)
                | Q(lot__farmer__username__icontains=search)
                | Q(payer_reference__icontains=search)
            )

        filtered_txs = list(qs)

        return Response({
            'summary': {
                'total_transactions_count': len(base_txs),
                'pending_verification_count': sum(1 for t in base_txs if t.status == 'pending_verification'),
                'completed_count': sum(1 for t in base_txs if t.status == 'approved'),
                'rejected_count': sum(1 for t in base_txs if t.status == 'rejected'),
                'awaiting_buyer_count': len(awaiting_lots),
                'total_completed_amount': str(total_completed.quantize(Decimal('0.01'))),
                'total_pending_verification_amount': str(total_pending_verification.quantize(Decimal('0.01'))),
                'total_awaiting_buyer_amount': str(total_awaiting_buyer.quantize(Decimal('0.01'))),
                'total_pending_amount': str(
                    (total_pending_verification + total_awaiting_buyer).quantize(Decimal('0.01'))
                ),
                'total_rejected_amount': str(total_rejected.quantize(Decimal('0.01'))),
            },
            'transactions': PaymentTransactionSerializer(
                filtered_txs,
                many=True,
                context={'request': request},
            ).data,
            'awaiting_buyer_lots': [
                serialize_sold_lot_summary(lot, request=request) for lot in awaiting_lots
            ],
        })


class AdminVerifyPaymentView(APIView):
    """Admin: approve or reject a manual/simulated payment verification submission."""

    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        serializer = AdminVerifyPaymentSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        action = serializer.validated_data['action']
        remarks = (serializer.validated_data.get('remarks') or '').strip()

        with transaction.atomic():
            tx = get_object_or_404(
                PaymentTransaction.objects.select_for_update().select_related(
                    'lot',
                    'lot__farmer',
                    'lot__winner',
                ),
                pk=pk,
            )
            lot = Lot.objects.select_for_update().get(pk=tx.lot_id)

            if tx.status != 'pending_verification':
                return Response(
                    {
                        'error': (
                            f"Only payments with 'Pending Verification' status can be verified "
                            f"(current status: {tx.get_status_display()})."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            now = timezone.now()
            tx.verified_by = request.user
            tx.verified_at = now
            if remarks:
                tx.admin_remarks = remarks

            if action == 'approve':
                if lot.payment_status == 'paid':
                    return Response(
                        {'error': 'This auction lot is already marked as Paid.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                tx.status = 'approved'
                lot.payment_status = 'paid'
                msg = f"Payment {tx.transaction_id} approved and lot '{lot.lot_name}' marked as Paid."
            else:
                tx.status = 'rejected'
                lot.payment_status = 'payment_rejected'
                msg = f"Payment {tx.transaction_id} verification rejected."

            tx.save(update_fields=['status', 'admin_remarks', 'verified_by', 'verified_at', 'updated_at'])
            lot.save(update_fields=['payment_status'])
            tx.lot = lot

        return Response({
            'message': msg,
            'transaction': PaymentTransactionSerializer(
                tx,
                context={'request': request},
            ).data,
        })
