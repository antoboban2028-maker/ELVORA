from django.contrib.auth.models import User
from django.db import models


class Dryer(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    ]

    owner = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='dryers',
    )
    dryer_name = models.CharField(max_length=120)
    owner_name = models.CharField(max_length=120)
    contact_number = models.CharField(max_length=20)
    location = models.CharField(max_length=150)
    dryer_type = models.CharField(max_length=100)
    max_capacity_kg = models.DecimalField(max_digits=10, decimal_places=2)
    operating_hours = models.CharField(max_length=120)
    charge_per_kg = models.DecimalField(max_digits=10, decimal_places=2)
    image = models.ImageField(upload_to='dryers/', blank=True, null=True)
    description = models.TextField(blank=True, default='')

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending',
    )
    admin_remarks = models.TextField(blank=True, default='')
    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.dryer_name} ({self.get_status_display()})"


class DryerBooking(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('completed', 'Completed'),
        ('cancelled', 'Cancelled'),
    ]

    dryer = models.ForeignKey(
        Dryer,
        on_delete=models.CASCADE,
        related_name='bookings',
    )
    farmer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='dryer_bookings',
    )
    booking_date = models.DateField()
    preferred_time = models.TimeField()
    quantity_kg = models.DecimalField(max_digits=10, decimal_places=2)
    contact_number = models.CharField(max_length=20)
    notes = models.TextField(blank=True, default='')

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending',
    )
    owner_remarks = models.TextField(blank=True, default='')
    total_estimated_charge = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-booking_date', '-created_at']

    def __str__(self):
        return f"{self.farmer.username} -> {self.dryer.dryer_name} ({self.booking_date}, {self.get_status_display()})"
