import secrets

from django.contrib.auth.models import User
from django.db import models
from django.db.models import Q
from django.utils import timezone


def generate_unique_transaction_id() -> str:
    """Generate a readable unique transaction ID for ELVORA payment records."""
    stamp = timezone.now().strftime('%Y%m%d')
    token = secrets.token_hex(4).upper()
    return f"ELV-TXN-{stamp}-{token}"


class PaymentTransaction(models.Model):
    PAYMENT_METHOD_CHOICES = [
        ('upi', 'UPI'),
        ('bank_transfer', 'Bank Transfer'),
        ('cash', 'Cash'),
    ]

    STATUS_CHOICES = [
        ('pending_verification', 'Pending Verification'),
        ('approved', 'Completed'),
        ('rejected', 'Rejected'),
    ]

    transaction_id = models.CharField(
        max_length=40,
        unique=True,
        db_index=True,
        editable=False,
    )
    lot = models.ForeignKey(
        'lots.Lot',
        on_delete=models.CASCADE,
        related_name='payment_transactions',
    )
    winning_bid_record = models.ForeignKey(
        'lots.Bid',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='payment_transactions',
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    payment_method = models.CharField(
        max_length=20,
        choices=PAYMENT_METHOD_CHOICES,
    )
    payer_reference = models.CharField(max_length=120, blank=True, default='')
    is_simulated_confirmation = models.BooleanField(default=True)

    status = models.CharField(
        max_length=25,
        choices=STATUS_CHOICES,
        default='pending_verification',
        db_index=True,
    )
    admin_remarks = models.TextField(blank=True, default='')
    verified_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verified_payments',
    )
    verified_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['lot'],
                condition=Q(status__in=['pending_verification', 'approved']),
                name='unique_active_or_completed_payment_per_lot',
            )
        ]

    def __str__(self):
        return f"{self.transaction_id} | {self.lot.lot_name} | ₹{self.amount} ({self.get_status_display()})"
