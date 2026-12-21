import re
from decimal import Decimal

from rest_framework import serializers

from .models import PaymentTransaction

SENSITIVE_INPUT_KEYS = {
    'card',
    'card_number',
    'card_no',
    'cvv',
    'cvc',
    'expiry',
    'exp_date',
    'upi_pin',
    'pin',
    'mpin',
    'password',
    'passcode',
    'bank_account',
    'account_number',
    'account_no',
    'routing_number',
    'ifsc',
    'secret',
}

METHOD_ALIASES = {
    'upi': 'upi',
    'bank_transfer': 'bank_transfer',
    'bank transfer': 'bank_transfer',
    'cash': 'cash',
}


def _check_sensitive_keys(raw_data):
    if isinstance(raw_data, dict):
        lower_keys = {str(k).strip().lower() for k in raw_data.keys()}
        found = lower_keys & SENSITIVE_INPUT_KEYS
        if found:
            raise serializers.ValidationError({
                'non_field_errors': [
                    "Do not submit sensitive payment credentials such as card numbers, UPI PINs, passwords, or bank account details."
                ]
            })


def _check_sensitive_reference(reference_text: str):
    text = (reference_text or '').strip()
    if text:
        lower = text.lower()
        if any(phrase in lower for phrase in ('upi pin', 'cvv', 'cvc', 'password', 'mpin', 'ifsc')):
            raise serializers.ValidationError(
                "Reference note must not contain sensitive credential labels (PINs, CVV, passwords, or IFSC)."
            )
        # Reject contiguous digit sequences that look like card numbers or long bank account numbers
        for digits in re.findall(r'\d+', re.sub(r'[\s\-]', '', text)):
            if len(digits) >= 12:
                raise serializers.ValidationError(
                    "Do not enter card numbers or full bank account numbers in the reference field."
                )


class PaymentTransactionSerializer(serializers.ModelSerializer):
    lot_name = serializers.CharField(source='lot.lot_name', read_only=True)
    lot_grade = serializers.CharField(source='lot.grade', read_only=True)
    lot_quantity = serializers.DecimalField(
        source='lot.quantity',
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )
    lot_location = serializers.CharField(source='lot.location', read_only=True)
    lot_harvest_date = serializers.DateField(source='lot.harvest_date', read_only=True)
    lot_status = serializers.CharField(source='lot.status', read_only=True)
    lot_payment_status = serializers.CharField(source='lot.payment_status', read_only=True)
    lot_payment_status_display = serializers.CharField(
        source='lot.get_payment_status_display',
        read_only=True,
    )
    lot_image = serializers.SerializerMethodField()
    lot_closed_at = serializers.DateTimeField(source='lot.closed_at', read_only=True)
    winning_bid = serializers.DecimalField(
        source='lot.winning_bid',
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    buyer_id = serializers.IntegerField(source='lot.winner_id', read_only=True)
    buyer_username = serializers.CharField(source='lot.winner.username', read_only=True)
    buyer_email = serializers.SerializerMethodField()
    buyer_phone = serializers.SerializerMethodField()

    farmer_id = serializers.IntegerField(source='lot.farmer_id', read_only=True)
    farmer_username = serializers.CharField(source='lot.farmer.username', read_only=True)
    farmer_email = serializers.SerializerMethodField()
    farmer_phone = serializers.SerializerMethodField()

    payment_method_display = serializers.CharField(
        source='get_payment_method_display',
        read_only=True,
    )
    status_display = serializers.CharField(
        source='get_status_display',
        read_only=True,
    )
    verified_by_username = serializers.SerializerMethodField()

    class Meta:
        model = PaymentTransaction
        fields = [
            'id',
            'transaction_id',
            'lot',
            'lot_name',
            'lot_grade',
            'lot_quantity',
            'lot_location',
            'lot_harvest_date',
            'lot_status',
            'lot_payment_status',
            'lot_payment_status_display',
            'lot_image',
            'lot_closed_at',
            'winning_bid',
            'winning_bid_record',
            'amount',
            'buyer_id',
            'buyer_username',
            'buyer_email',
            'buyer_phone',
            'farmer_id',
            'farmer_username',
            'farmer_email',
            'farmer_phone',
            'payment_method',
            'payment_method_display',
            'payer_reference',
            'is_simulated_confirmation',
            'status',
            'status_display',
            'admin_remarks',
            'verified_by',
            'verified_by_username',
            'verified_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def _is_authorized_viewer(self, obj) -> bool:
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        return (
            user.is_superuser
            or user.id == obj.lot.winner_id
            or user.id == obj.lot.farmer_id
        )

    def get_lot_image(self, obj):
        if not obj.lot.image:
            return None
        request = self.context.get('request')
        url = obj.lot.image.url
        return request.build_absolute_uri(url) if request else url

    def get_buyer_email(self, obj):
        if self._is_authorized_viewer(obj) and obj.lot.winner:
            return obj.lot.winner.email
        return None

    def get_buyer_phone(self, obj):
        if self._is_authorized_viewer(obj) and obj.lot.winner:
            profile = getattr(obj.lot.winner, 'profile', None)
            return profile.phone if profile else None
        return None

    def get_farmer_email(self, obj):
        if self._is_authorized_viewer(obj) and obj.lot.farmer:
            return obj.lot.farmer.email
        return None

    def get_farmer_phone(self, obj):
        if self._is_authorized_viewer(obj) and obj.lot.farmer:
            profile = getattr(obj.lot.farmer, 'profile', None)
            return profile.phone if profile else None
        return None

    def get_verified_by_username(self, obj):
        return obj.verified_by.username if obj.verified_by else None


class PaymentSubmissionSerializer(serializers.Serializer):
    lot_id = serializers.IntegerField(min_value=1)
    payment_method = serializers.ChoiceField(
        choices=PaymentTransaction.PAYMENT_METHOD_CHOICES,
    )
    payer_reference = serializers.CharField(
        max_length=120,
        required=False,
        allow_blank=True,
        default='',
    )

    def to_internal_value(self, data):
        _check_sensitive_keys(data)
        if isinstance(data, dict) and 'payment_method' in data:
            raw_method = str(data.get('payment_method') or '').strip().lower()
            normalized = METHOD_ALIASES.get(raw_method)
            if normalized:
                mutable = data.copy()
                mutable['payment_method'] = normalized
                data = mutable
        return super().to_internal_value(data)

    def validate_payer_reference(self, value):
        text = " ".join((value or '').strip().split())
        _check_sensitive_reference(text)
        return text


class AdminVerifyPaymentSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['approve', 'reject'])
    remarks = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        default='',
    )


def serialize_sold_lot_summary(lot, request=None) -> dict:
    """Serialize an existing sold Lot along with its payment transactions without duplicating Lot columns."""
    txs = list(lot.payment_transactions.all())
    latest_tx = txs[0] if txs else None
    has_active_or_done = any(
        t.status in ('pending_verification', 'approved') for t in txs
    )
    total_payable = (
        (lot.winning_bid * lot.quantity).quantize(Decimal('0.01'))
        if lot.winning_bid is not None
        else Decimal('0.00')
    )
    farmer_profile = getattr(lot.farmer, 'profile', None)
    winner_profile = getattr(lot.winner, 'profile', None) if lot.winner else None

    lot_image = None
    if lot.image:
        lot_image = request.build_absolute_uri(lot.image.url) if request else lot.image.url

    return {
        'lot_id': lot.id,
        'lot_name': lot.lot_name,
        'grade': lot.grade,
        'location': lot.location,
        'quantity': str(lot.quantity),
        'harvest_date': str(lot.harvest_date),
        'lot_image': lot_image,
        'closed_at': lot.closed_at,
        'winning_bid': str(lot.winning_bid) if lot.winning_bid is not None else None,
        'total_payable': str(total_payable),
        'lot_payment_status': lot.payment_status,
        'lot_payment_status_display': lot.get_payment_status_display(),
        'farmer_id': lot.farmer_id,
        'farmer_username': lot.farmer.username,
        'farmer_email': lot.farmer.email,
        'farmer_phone': farmer_profile.phone if farmer_profile else None,
        'winner_id': lot.winner_id,
        'winner_username': lot.winner.username if lot.winner else None,
        'winner_email': lot.winner.email if lot.winner else None,
        'winner_phone': winner_profile.phone if winner_profile else None,
        'can_submit_payment': (
            lot.status == 'sold'
            and not has_active_or_done
            and lot.payment_status != 'paid'
        ),
        'latest_transaction': (
            PaymentTransactionSerializer(latest_tx, context={'request': request}).data
            if latest_tx
            else None
        ),
    }
