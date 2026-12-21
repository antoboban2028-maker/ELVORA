from django.contrib.auth.models import User
from django.db import models


class HistoricalAuctionPrice(models.Model):
    GRADE_CHOICES = [
        ('Premium', 'Premium'),
        ('Standard', 'Standard'),
        ('Substandard', 'Substandard'),
        ('Defects', 'Defects'),
    ]

    auction_date = models.DateField(db_index=True)
    grade = models.CharField(
        max_length=20,
        choices=GRADE_CHOICES,
        db_index=True,
    )
    location = models.CharField(max_length=150, db_index=True)
    quantity_kg = models.DecimalField(max_digits=10, decimal_places=2)
    actual_price_per_kg = models.DecimalField(max_digits=10, decimal_places=2)
    moisture_pct = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )
    lot_reference = models.CharField(max_length=120, blank=True, default='')

    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='historical_price_records',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-auction_date', '-created_at']

    def __str__(self):
        return f"{self.auction_date} | {self.grade} | {self.location} | ₹{self.actual_price_per_kg}/kg"
