from decimal import Decimal
from django.utils import timezone
from rest_framework import serializers
from .models import Lot, Bid


class BidSerializer(serializers.ModelSerializer):
    buyer_username = serializers.CharField(source='buyer.username', read_only=True)
    lot_name = serializers.CharField(source='lot.lot_name', read_only=True)

    class Meta:
        model = Bid
        fields = [
            'id',
            'lot',
            'lot_name',
            'buyer',
            'buyer_username',
            'amount',
            'created_at',
        ]
        read_only_fields = ['lot', 'buyer', 'created_at']


class LotSerializer(serializers.ModelSerializer):
    farmer_username = serializers.CharField(source='farmer.username', read_only=True)
    winner_username = serializers.SerializerMethodField()
    winner_email = serializers.SerializerMethodField()
    winner_phone = serializers.SerializerMethodField()
    total_winning_amount = serializers.SerializerMethodField()
    payment_status_display = serializers.CharField(
        source='get_payment_status_display', read_only=True
    )
    is_auction_ended = serializers.SerializerMethodField()
    highest_bid = serializers.SerializerMethodField()
    highest_bidder = serializers.SerializerMethodField()
    bid_count = serializers.SerializerMethodField()
    user_bid_status = serializers.SerializerMethodField()
    user_highest_bid = serializers.SerializerMethodField()

    class Meta:
        model = Lot
        fields = [
            'id',
            'farmer',
            'farmer_username',
            'lot_name',
            'quantity',
            'price_per_kg',
            'harvest_date',
            'moisture',
            'location',
            'grade',
            'description',
            'image',
            'status',
            'auction_end_time',
            'winner',
            'winner_username',
            'winner_email',
            'winner_phone',
            'winning_bid',
            'total_winning_amount',
            'payment_status',
            'payment_status_display',
            'closed_at',
            'is_auction_ended',
            'created_at',
            'highest_bid',
            'highest_bidder',
            'bid_count',
            'user_bid_status',
            'user_highest_bid',
        ]
        read_only_fields = [
            'farmer',
            'status',
            'created_at',
            'winner',
            'winning_bid',
            'payment_status',
            'closed_at',
        ]

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError("Quantity must be greater than 0.")
        return value

    def validate_price_per_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Price per kg must be greater than 0.")
        return value

    def validate_moisture(self, value):
        if value < 0 or value > 100:
            raise serializers.ValidationError("Moisture must be between 0 and 100%.")
        return value

    def validate_auction_end_time(self, value):
        if value is not None and value <= timezone.now():
            raise serializers.ValidationError(
                "Auction end date and time must be in the future."
            )
        return value

    def _can_view_winner_contact(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or not obj.winner_id:
            return False
        return (
            user.is_superuser
            or user.id == obj.farmer_id
            or user.id == obj.winner_id
        )

    def get_winner_username(self, obj):
        return obj.winner.username if obj.winner else None

    def get_winner_email(self, obj):
        if self._can_view_winner_contact(obj):
            return obj.winner.email
        return None

    def get_winner_phone(self, obj):
        if self._can_view_winner_contact(obj):
            profile = getattr(obj.winner, 'profile', None)
            return profile.phone if profile else None
        return None

    def get_total_winning_amount(self, obj):
        if obj.winning_bid is not None:
            total = (obj.winning_bid * obj.quantity).quantize(Decimal('0.01'))
            return str(total)
        return None

    def get_is_auction_ended(self, obj):
        if obj.status in ('sold', 'unsold'):
            return True
        if obj.status == 'approved' and obj.auction_end_time:
            return timezone.now() >= obj.auction_end_time
        return False

    def _get_top_bid(self, obj):
        if not hasattr(obj, '_cached_top_bid'):
            obj._cached_top_bid = (
                obj.bids.select_related('buyer').order_by('-amount', '-created_at').first()
            )
        return obj._cached_top_bid

    def get_highest_bid(self, obj):
        if obj.winning_bid is not None:
            return str(obj.winning_bid)
        top_bid = self._get_top_bid(obj)
        return str(top_bid.amount) if top_bid else None

    def get_highest_bidder(self, obj):
        if obj.winner is not None:
            return obj.winner.username
        top_bid = self._get_top_bid(obj)
        return top_bid.buyer.username if top_bid else None

    def get_bid_count(self, obj):
        return obj.bids.count()

    def get_user_bid_status(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None
        user_top = obj.bids.filter(buyer=user).order_by('-amount', '-created_at').first()
        if not user_top:
            return None
        if obj.status == 'sold':
            return 'won' if obj.winner_id == user.id else 'lost'
        if obj.status == 'unsold':
            return 'lost'
        top_bid = self._get_top_bid(obj)
        if top_bid and top_bid.buyer_id == user.id:
            return 'leading'
        return 'outbid'

    def get_user_highest_bid(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None
        user_top = obj.bids.filter(buyer=user).order_by('-amount', '-created_at').first()
        return str(user_top.amount) if user_top else None
