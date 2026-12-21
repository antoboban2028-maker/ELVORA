from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from .ml_engine import SUPPORTED_GRADES
from .models import HistoricalAuctionPrice


class HistoricalAuctionPriceSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(
        source='created_by.username',
        read_only=True,
    )
    total_value = serializers.SerializerMethodField()
    moisture_pct = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        allow_null=True,
    )

    class Meta:
        model = HistoricalAuctionPrice
        fields = [
            'id',
            'auction_date',
            'grade',
            'location',
            'quantity_kg',
            'actual_price_per_kg',
            'moisture_pct',
            'lot_reference',
            'created_by',
            'created_by_username',
            'total_value',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def to_internal_value(self, data):
        if hasattr(data, 'copy') and 'moisture_pct' in data and data.get('moisture_pct') == '':
            mutable = data.copy()
            mutable['moisture_pct'] = None
            data = mutable
        return super().to_internal_value(data)

    def get_total_value(self, obj):
        val = (obj.quantity_kg * obj.actual_price_per_kg).quantize(Decimal('0.01'))
        return str(val)

    def validate_auction_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("Historical auction date cannot be in the future.")
        return value

    def validate_location(self, value):
        text = " ".join((value or "").strip().split())
        if not text:
            raise serializers.ValidationError("Market location is required.")
        return text

    def validate_quantity_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Quantity (kg) must be greater than 0.")
        return value

    def validate_actual_price_per_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Actual auction price per kg must be greater than 0.")
        return value

    def validate_moisture_pct(self, value):
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError("Moisture percentage must be between 0 and 100.")
        return value


class PricePredictionRequestSerializer(serializers.Serializer):
    grade = serializers.ChoiceField(choices=SUPPORTED_GRADES)
    quantity_kg = serializers.DecimalField(max_digits=10, decimal_places=2)
    location = serializers.CharField(max_length=150)
    moisture_pct = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=None,
    )
    prediction_month = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
        max_value=12,
        default=None,
    )

    def to_internal_value(self, data):
        if hasattr(data, 'copy'):
            mutable = data.copy()
            changed = False
            if mutable.get('moisture_pct') == '':
                mutable['moisture_pct'] = None
                changed = True
            if mutable.get('prediction_month') == '':
                mutable['prediction_month'] = None
                changed = True
            if changed:
                data = mutable
        return super().to_internal_value(data)

    def validate_quantity_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Quantity (kg) must be greater than 0.")
        return value

    def validate_location(self, value):
        text = " ".join((value or "").strip().split())
        if not text:
            raise serializers.ValidationError("Current market location is required.")
        return text

    def validate_moisture_pct(self, value):
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError("Moisture percentage must be between 0 and 100.")
        return value
