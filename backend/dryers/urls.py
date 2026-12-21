from django.urls import path
from .views import (
    AdminDryerActionView,
    AdminDryerDetailManageView,
    AdminDryersListView,
    AvailableDryersView,
    DryerBookingActionView,
    DryerBookingCreateView,
    DryerDetailManageView,
    DryerRegisterView,
    MyDryerBookingsView,
    MyDryersView,
    OwnerDryerBookingsView,
)

urlpatterns = [
    # Farmer dryer registration & management
    path('register/', DryerRegisterView.as_view(), name='dryer-register'),
    path('my-dryers/', MyDryersView.as_view(), name='my-dryers'),
    path('available/', AvailableDryersView.as_view(), name='available-dryers'),
    path('<int:pk>/', DryerDetailManageView.as_view(), name='dryer-detail-manage'),

    # Dryer bookings & owner request management
    path('bookings/create/', DryerBookingCreateView.as_view(), name='dryer-booking-create'),
    path('bookings/my-bookings/', MyDryerBookingsView.as_view(), name='my-dryer-bookings'),
    path('bookings/owner-bookings/', OwnerDryerBookingsView.as_view(), name='owner-dryer-bookings'),
    path('bookings/<int:pk>/action/', DryerBookingActionView.as_view(), name='dryer-booking-action'),

    # Admin dryer management
    path('admin/all/', AdminDryersListView.as_view(), name='admin-dryers-all'),
    path('admin/<int:pk>/', AdminDryerDetailManageView.as_view(), name='admin-dryer-manage'),
    path('admin/<int:pk>/<str:action>/', AdminDryerActionView.as_view(), name='admin-dryer-action'),
]
