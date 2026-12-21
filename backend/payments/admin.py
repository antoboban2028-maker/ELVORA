from django.contrib import admin
from .models import PaymentTransaction


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = (
        'transaction_id',
        'lot',
        'payment_method',
        'amount',
        'status',
        'verified_by',
        'created_at',
    )
    list_filter = ('status', 'payment_method', 'created_at')
    search_fields = (
        'transaction_id',
        'lot__lot_name',
        'lot__winner__username',
        'lot__farmer__username',
    )
