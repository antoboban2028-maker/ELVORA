from django.db.models import Count
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DismissedPeriodicEvent, Notification
from .serializers import NotificationSerializer
from .services import PERIODIC_EVENT_PREFIXES, sync_periodic_notifications_for_user


def _get_owned_notification(user, pk):
    notif = Notification.objects.filter(pk=pk).first()
    if not notif:
        return None, Response(
            {'error': 'Notification not found.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    if notif.recipient_id != user.id:
        return None, Response(
            {'error': 'You do not have permission to access this notification.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    return notif, None


class NotificationListView(APIView):
    """List notifications strictly belonging to the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        sync_periodic_notifications_for_user(request.user)

        base_qs = Notification.objects.filter(recipient=request.user)
        unread_count = base_qs.filter(is_read=False).count()
        total_count = base_qs.count()

        cat_rows = base_qs.values('category').annotate(count=Count('id'))
        category_counts = {row['category']: row['count'] for row in cat_rows}

        qs = base_qs.order_by('-created_at', '-id')
        category = request.query_params.get('category', '').strip().lower()
        read_status = request.query_params.get('status', '').strip().lower()
        is_read_param = request.query_params.get('is_read', '').strip().lower()
        limit_param = request.query_params.get('limit', '').strip()

        if category and category != 'all':
            qs = qs.filter(category=category)

        if read_status == 'unread' or is_read_param == 'false':
            qs = qs.filter(is_read=False)
        elif read_status == 'read' or is_read_param == 'true':
            qs = qs.filter(is_read=True)

        if limit_param:
            try:
                limit = max(1, min(100, int(limit_param)))
                qs = qs[:limit]
            except ValueError:
                pass

        return Response({
            'unread_count': unread_count,
            'total_count': total_count,
            'category_counts': category_counts,
            'notifications': NotificationSerializer(qs, many=True).data,
        })


class UnreadNotificationCountView(APIView):
    """Lightweight unread notification count endpoint for Navbar polling."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        sync_periodic_notifications_for_user(request.user)
        count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        return Response({'unread_count': count})


class MarkNotificationReadView(APIView):
    """Mark a single owned notification as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        notif, err_resp = _get_owned_notification(request.user, pk)
        if err_resp:
            return err_resp

        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=['is_read', 'read_at'])

        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()
        return Response({
            'message': 'Notification marked as read.',
            'notification': NotificationSerializer(notif).data,
            'unread_count': unread_count,
        })


class MarkAllNotificationsReadView(APIView):
    """Mark all unread notifications owned by the user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        category = (
            request.data.get('category')
            or request.query_params.get('category')
            or ''
        ).strip().lower()

        qs = Notification.objects.filter(recipient=request.user, is_read=False)
        if category and category != 'all':
            qs = qs.filter(category=category)

        now = timezone.now()
        updated = qs.update(is_read=True, read_at=now)
        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()

        return Response({
            'message': f"Marked {updated} notification(s) as read.",
            'updated_count': updated,
            'unread_count': unread_count,
        })


class DeleteNotificationView(APIView):
    """Delete a single owned notification."""

    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        notif, err_resp = _get_owned_notification(request.user, pk)
        if err_resp:
            return err_resp

        event_key = notif.event_key
        if event_key and event_key.startswith(PERIODIC_EVENT_PREFIXES):
            DismissedPeriodicEvent.objects.get_or_create(
                recipient=request.user,
                event_key=event_key,
            )

        notif.delete()
        unread_count = Notification.objects.filter(
            recipient=request.user,
            is_read=False,
        ).count()

        return Response({
            'message': 'Notification deleted successfully.',
            'unread_count': unread_count,
        })
