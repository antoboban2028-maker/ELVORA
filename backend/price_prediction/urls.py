from django.urls import path

from .views import (
    AdminHistoricalPriceDetailView,
    AdminHistoricalPriceListCreateView,
    AdminTrainPriceModelView,
    PredictPriceAPIView,
    PriceOverviewAndReportsView,
)

urlpatterns = [
    # Farmer, Buyer & Admin shared overview / trends / prediction
    path('overview/', PriceOverviewAndReportsView.as_view(), name='price-prediction-overview'),
    path('predict/', PredictPriceAPIView.as_view(), name='price-prediction-predict'),

    # Admin historical auction record management & model training
    path('admin/records/', AdminHistoricalPriceListCreateView.as_view(), name='price-admin-records'),
    path('admin/records/<int:pk>/', AdminHistoricalPriceDetailView.as_view(), name='price-admin-record-detail'),
    path('admin/train/', AdminTrainPriceModelView.as_view(), name='price-admin-train'),
]
