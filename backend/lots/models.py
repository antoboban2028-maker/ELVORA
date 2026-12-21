from django.db import models
from django.contrib.auth.models import User


class Lot(models.Model):

    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('sold', 'Sold'),
        ('unsold', 'Unsold'),
    ]

    PAYMENT_STATUS_CHOICES = [
        ('not_applicable', 'Not Applicable'),
        ('pending_payment', 'Pending Payment'),
        ('under_verification', 'Under Verification'),
        ('paid', 'Paid'),
        ('payment_rejected', 'Payment Rejected'),
    ]

    farmer = models.ForeignKey(User, on_delete=models.CASCADE)

    lot_name = models.CharField(max_length=100)
    quantity = models.DecimalField(max_digits=10, decimal_places=2)
    price_per_kg = models.DecimalField(max_digits=10, decimal_places=2)

    harvest_date = models.DateField()
    moisture = models.DecimalField(max_digits=5, decimal_places=2)
    location = models.CharField(max_length=150, blank=True, default='')
    grade = models.CharField(max_length=50, blank=True, default='')

    description = models.TextField(blank=True)
    image = models.ImageField(upload_to='lots/', blank=True, null=True)

    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default='pending'
    )

    auction_end_time = models.DateTimeField(null=True, blank=True)
    winner = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='won_lots',
    )
    winning_bid = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    payment_status = models.CharField(
        max_length=20,
        choices=PAYMENT_STATUS_CHOICES,
        default='not_applicable',
    )
    closed_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.lot_name


class Bid(models.Model):
    lot = models.ForeignKey(Lot, on_delete=models.CASCADE, related_name='bids')
    buyer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='bids')
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-amount', '-created_at']

    def __str__(self):
        return f"{self.buyer.username} bid ₹{self.amount} on {self.lot.lot_name}"