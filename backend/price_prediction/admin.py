from django.contrib import admin
from .models import HistoricalAuctionPrice


@admin.register(HistoricalAuctionPrice)
class HistoricalAuctionPriceAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'auction_date',
        'grade',
        'location',
        'quantity_kg',
        'actual_price_per_kg',
        'moisture_pct',
        'lot_reference',
        'created_at',
    )
    list_filter = ('grade', 'auction_date', 'location')
    search_fields = ('location', 'lot_reference')
