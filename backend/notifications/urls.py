from django.urls import path

from .views import (
    DeleteNotificationView,
    MarkAllNotificationsReadView,
    MarkNotificationReadView,
    NotificationListView,
    UnreadNotificationCountView,
)

urlpatterns = [
    path('', NotificationListView.as_view(), name='notifications-list'),
    path('unread-count/', UnreadNotificationCountView.as_view(), name='notifications-unread-count'),
    path('read-all/', MarkAllNotificationsReadView.as_view(), name='notifications-read-all'),
    path('<int:pk>/read/', MarkNotificationReadView.as_view(), name='notifications-mark-read'),
    path('<int:pk>/delete/', DeleteNotificationView.as_view(), name='notifications-delete'),
]
