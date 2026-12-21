from django.contrib import admin
from .models import Dryer, DryerBooking


@admin.register(Dryer)
class DryerAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'dryer_name',
        'owner',
        'owner_name',
        'location',
        'dryer_type',
        'max_capacity_kg',
        'charge_per_kg',
        'status',
        'is_active',
        'created_at',
    )
    list_filter = ('status', 'is_active', 'dryer_type')
    search_fields = ('dryer_name', 'owner_name', 'location', 'owner__username')


@admin.register(DryerBooking)
class DryerBookingAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'dryer',
        'farmer',
        'booking_date',
        'preferred_time',
        'quantity_kg',
        'total_estimated_charge',
        'status',
        'created_at',
    )
    list_filter = ('status', 'booking_date')
    search_fields = ('dryer__dryer_name', 'farmer__username', 'contact_number')
