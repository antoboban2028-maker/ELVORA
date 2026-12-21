from django.urls import path

from .views import (
    AdminPaymentsListView,
    AdminVerifyPaymentView,
    BuyerPaymentsOverviewView,
    BuyerSubmitPaymentView,
    FarmerPaymentHistoryView,
    PaymentTransactionDetailView,
)

urlpatterns = [
    # Buyer payments
    path('buyer/', BuyerPaymentsOverviewView.as_view(), name='payments-buyer-overview'),
    path('submit/', BuyerSubmitPaymentView.as_view(), name='payments-submit'),

    # Farmer payment history
    path('farmer/', FarmerPaymentHistoryView.as_view(), name='payments-farmer-history'),

    # Shared authorized transaction receipt lookup (relevant buyer, farmer, or admin only)
    path('transactions/<int:pk>/', PaymentTransactionDetailView.as_view(), name='payments-transaction-detail'),

    # Admin payment verification & reporting
    path('admin/transactions/', AdminPaymentsListView.as_view(), name='payments-admin-transactions'),
    path('admin/transactions/<int:pk>/verify/', AdminVerifyPaymentView.as_view(), name='payments-admin-verify'),
]
