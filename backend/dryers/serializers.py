import re
from decimal import Decimal

from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import serializers

from .models import Dryer, DryerBooking


def _validate_non_empty_text(value: str, label: str) -> str:
    text = (value or '').strip()
    if not text:
        raise serializers.ValidationError(f"{label} is required.")
    return text


def _validate_contact_number(value: str) -> str:
    text = (value or '').strip()
    if not text:
        raise serializers.ValidationError("Contact number is required.")
    if not re.fullmatch(r'[0-9+\-\s()]{7,20}', text):
        raise serializers.ValidationError("Please enter a valid contact number.")
    digits = re.sub(r'\D', '', text)
    if len(digits) < 7 or len(digits) > 15:
        raise serializers.ValidationError("Contact number must contain between 7 and 15 digits.")
    return text


class DryerSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source='owner.username', read_only=True)
    owner_email = serializers.EmailField(source='owner.email', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    booking_count = serializers.SerializerMethodField()
    pending_booking_count = serializers.SerializerMethodField()
    available_capacity_for_date = serializers.SerializerMethodField()

    class Meta:
        model = Dryer
        fields = [
            'id',
            'owner',
            'owner_username',
            'owner_email',
            'dryer_name',
            'owner_name',
            'contact_number',
            'location',
            'dryer_type',
            'max_capacity_kg',
            'operating_hours',
            'charge_per_kg',
            'image',
            'description',
            'status',
            'status_display',
            'admin_remarks',
            'is_active',
            'booking_count',
            'pending_booking_count',
            'available_capacity_for_date',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'owner',
            'status',
            'admin_remarks',
            'is_active',
            'created_at',
            'updated_at',
        ]

    def validate_dryer_name(self, value):
        return _validate_non_empty_text(value, "Dryer name")

    def validate_owner_name(self, value):
        return _validate_non_empty_text(value, "Owner name")

    def validate_location(self, value):
        return _validate_non_empty_text(value, "Location")

    def validate_dryer_type(self, value):
        return _validate_non_empty_text(value, "Dryer type")

    def validate_operating_hours(self, value):
        return _validate_non_empty_text(value, "Operating hours")

    def validate_contact_number(self, value):
        return _validate_contact_number(value)

    def validate_max_capacity_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Maximum capacity (kg) must be greater than 0.")
        return value

    def validate_charge_per_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Drying charge per kg must be greater than 0.")
        return value

    def get_booking_count(self, obj):
        if hasattr(obj, '_prefetched_objects_cache') and 'bookings' in obj._prefetched_objects_cache:
            return len(obj.bookings.all())
        return obj.bookings.count()

    def get_pending_booking_count(self, obj):
        if hasattr(obj, '_prefetched_objects_cache') and 'bookings' in obj._prefetched_objects_cache:
            return sum(1 for b in obj.bookings.all() if b.status == 'pending')
        return obj.bookings.filter(status='pending').count()

    def get_available_capacity_for_date(self, obj):
        target_date = self.context.get('target_date')
        if not target_date:
            return None
        used = obj.bookings.filter(
            booking_date=target_date,
            status='approved',
        ).aggregate(
            total=Coalesce(Sum('quantity_kg'), Decimal('0.00'))
        )['total']
        remaining = max(Decimal('0.00'), obj.max_capacity_kg - used)
        return str(remaining.quantize(Decimal('0.01')))


class AdminDryerManageSerializer(DryerSerializer):
    """Serializer for administrator updates to dryer status, active state, and specs."""

    class Meta(DryerSerializer.Meta):
        read_only_fields = ['owner', 'created_at', 'updated_at']


class DryerBookingSerializer(serializers.ModelSerializer):
    dryer_name = serializers.CharField(source='dryer.dryer_name', read_only=True)
    dryer_location = serializers.CharField(source='dryer.location', read_only=True)
    dryer_type = serializers.CharField(source='dryer.dryer_type', read_only=True)
    dryer_charge_per_kg = serializers.DecimalField(
        source='dryer.charge_per_kg',
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )
    dryer_max_capacity_kg = serializers.DecimalField(
        source='dryer.max_capacity_kg',
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )
    dryer_operating_hours = serializers.CharField(
        source='dryer.operating_hours',
        read_only=True,
    )
    dryer_owner_id = serializers.IntegerField(source='dryer.owner_id', read_only=True)
    dryer_owner_username = serializers.CharField(source='dryer.owner.username', read_only=True)
    dryer_owner_name = serializers.CharField(source='dryer.owner_name', read_only=True)
    dryer_contact_number = serializers.CharField(source='dryer.contact_number', read_only=True)
    dryer_image = serializers.SerializerMethodField()

    farmer_username = serializers.CharField(source='farmer.username', read_only=True)
    farmer_email = serializers.EmailField(source='farmer.email', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    preferred_time = serializers.TimeField(
        input_formats=['%H:%M', '%H:%M:%S', '%I:%M %p'],
    )

    class Meta:
        model = DryerBooking
        fields = [
            'id',
            'dryer',
            'dryer_name',
            'dryer_location',
            'dryer_type',
            'dryer_charge_per_kg',
            'dryer_max_capacity_kg',
            'dryer_operating_hours',
            'dryer_owner_id',
            'dryer_owner_username',
            'dryer_owner_name',
            'dryer_contact_number',
            'dryer_image',
            'farmer',
            'farmer_username',
            'farmer_email',
            'booking_date',
            'preferred_time',
            'quantity_kg',
            'contact_number',
            'notes',
            'status',
            'status_display',
            'owner_remarks',
            'total_estimated_charge',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'farmer',
            'status',
            'owner_remarks',
            'total_estimated_charge',
            'created_at',
            'updated_at',
        ]

    def get_dryer_image(self, obj):
        if not obj.dryer.image:
            return None
        request = self.context.get('request')
        url = obj.dryer.image.url
        return request.build_absolute_uri(url) if request else url

    def validate_contact_number(self, value):
        return _validate_contact_number(value)

    def validate_booking_date(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError("Booking date cannot be in the past.")
        return value

    def validate_quantity_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError("Booking quantity (kg) must be greater than 0.")
        return value

    def validate(self, attrs):
        dryer = attrs.get('dryer')
        booking_date = attrs.get('booking_date')
        quantity_kg = attrs.get('quantity_kg')

        if dryer.status != 'approved' or not dryer.is_active:
            raise serializers.ValidationError({
                "dryer": "Bookings can only be requested for approved and active dryers."
            })

        if quantity_kg > dryer.max_capacity_kg:
            raise serializers.ValidationError({
                "quantity_kg": (
                    f"Requested quantity ({quantity_kg} kg) exceeds this dryer's "
                    f"maximum capacity ({dryer.max_capacity_kg} kg)."
                )
            })

        used_capacity = DryerBooking.objects.filter(
            dryer=dryer,
            booking_date=booking_date,
            status='approved',
        ).aggregate(
            total=Coalesce(Sum('quantity_kg'), Decimal('0.00'))
        )['total']
        remaining = max(Decimal('0.00'), dryer.max_capacity_kg - used_capacity)
        if quantity_kg > remaining:
            raise serializers.ValidationError({
                "quantity_kg": (
                    f"Dryer capacity exceeded for {booking_date}. "
                    f"Remaining available capacity on this date is {remaining.quantize(Decimal('0.01'))} kg."
                )
            })

        return attrs

    def create(self, validated_data):
        dryer = validated_data['dryer']
        quantity = validated_data['quantity_kg']
        estimated_charge = (quantity * dryer.charge_per_kg).quantize(Decimal('0.01'))
        return DryerBooking.objects.create(
            **validated_data,
            total_estimated_charge=estimated_charge,
        )
