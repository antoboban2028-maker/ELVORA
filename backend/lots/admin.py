from django.contrib import admin
from .models import Lot, Bid


@admin.register(Lot)
class LotAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'lot_name',
        'farmer',
        'quantity',
        'price_per_kg',
        'grade',
        'location',
        'status',
        'auction_end_time',
        'winner',
        'winning_bid',
        'payment_status',
        'created_at',
    )

    list_filter = ('status', 'payment_status', 'grade')
    search_fields = ('lot_name', 'farmer__username', 'location')

    actions = ['approve_lots', 'reject_lots']

    @admin.action(description='Approve selected lots')
    def approve_lots(self, request, queryset):
        queryset.update(status='approved')

    @admin.action(description='Reject selected lots')
    def reject_lots(self, request, queryset):
        queryset.update(status='rejected')


@admin.register(Bid)
class BidAdmin(admin.ModelAdmin):
    list_display = ('id', 'lot', 'buyer', 'amount', 'created_at')
    search_fields = ('lot__lot_name', 'buyer__username')