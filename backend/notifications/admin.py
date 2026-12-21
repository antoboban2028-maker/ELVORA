from django.contrib import admin

from .models import DismissedPeriodicEvent, Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'recipient',
        'category',
        'event_type',
        'title',
        'is_read',
        'created_at',
    )
    list_filter = ('category', 'event_type', 'is_read', 'created_at')
    search_fields = ('recipient__username', 'title', 'message', 'event_key')


@admin.register(DismissedPeriodicEvent)
class DismissedPeriodicEventAdmin(admin.ModelAdmin):
    list_display = ('id', 'recipient', 'event_key', 'dismissed_at')
    search_fields = ('recipient__username', 'event_key')
