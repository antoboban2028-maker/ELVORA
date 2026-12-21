from rest_framework import serializers

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(
        source='get_category_display',
        read_only=True,
    )

    class Meta:
        model = Notification
        fields = [
            'id',
            'title',
            'message',
            'category',
            'category_display',
            'event_type',
            'target_url',
            'is_read',
            'read_at',
            'created_at',
        ]
        read_only_fields = fields
