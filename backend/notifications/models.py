from django.contrib.auth.models import User
from django.db import models
from django.db.models import Q


class Notification(models.Model):
    CATEGORY_CHOICES = [
        ('lot', 'Lots'),
        ('auction', 'Auctions'),
        ('payment', 'Payments'),
        ('dryer', 'Dryers'),
        ('admin', 'Admin Actions'),
    ]

    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    category = models.CharField(
        max_length=30,
        choices=CATEGORY_CHOICES,
        default='lot',
        db_index=True,
    )
    event_type = models.CharField(max_length=60, db_index=True)
    target_url = models.CharField(max_length=200, blank=True, default='')

    # Optional idempotency key to prevent duplicate notifications per recipient
    event_key = models.CharField(max_length=160, null=True, blank=True)

    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['recipient', 'is_read', '-created_at']),
            models.Index(fields=['recipient', 'category', '-created_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['recipient', 'event_key'],
                condition=Q(event_key__isnull=False),
                name='unique_notification_per_recipient_event_key',
            )
        ]

    def __str__(self):
        state = 'Read' if self.is_read else 'Unread'
        return f"[{state}] {self.recipient.username}: {self.title}"


class DismissedPeriodicEvent(models.Model):
    """Prevents deleted periodic reminder notifications from being recreated on polling."""

    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='dismissed_periodic_events',
    )
    event_key = models.CharField(max_length=160)
    dismissed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['recipient', 'event_key'],
                name='unique_dismissed_periodic_event_per_user',
            )
        ]

    def __str__(self):
        return f"{self.recipient.username} dismissed {self.event_key}"
