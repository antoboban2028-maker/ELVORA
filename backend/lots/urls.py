from django.urls import path
from .views import (
    LotCreateView,
    MyLotsView,
    LotDetailManageView,
    BrowseLotsView,
    LotBidsView,
    PlaceBidView,
    MyBidsView,
    BuyerAuctionResultsView,
    RecentAuctionActivityView,
    AdminLotsView,
    AdminLotActionView,
    AdminCloseAuctionView,
    AICardamomGradeView,
    PricePredictionView,
    AdminTrainPriceModelView,
)

urlpatterns = [
    path('create/', LotCreateView.as_view(), name='lot-create'),
    path('my-lots/', MyLotsView.as_view(), name='my-lots'),
    path('browse/', BrowseLotsView.as_view(), name='browse-lots'),
    path('my-bids/', MyBidsView.as_view(), name='my-bids'),
    path('buyer-results/', BuyerAuctionResultsView.as_view(), name='buyer-results'),
    path('auction-activity/', RecentAuctionActivityView.as_view(), name='auction-activity'),

    path('<int:pk>/', LotDetailManageView.as_view(), name='lot-detail-manage'),
    path('<int:pk>/bids/', LotBidsView.as_view(), name='lot-bids'),
    path('<int:pk>/bid/', PlaceBidView.as_view(), name='lot-place-bid'),

    # AI & Analytics APIs
    path('ai/grade/', AICardamomGradeView.as_view(), name='ai-cardamom-grade'),
    path('ai/predict-price/', PricePredictionView.as_view(), name='ai-predict-price'),
    path('ai/train-price/', AdminTrainPriceModelView.as_view(), name='ai-train-price'),

    # Admin APIs
    path('admin/all/', AdminLotsView.as_view(), name='admin-lots'),
    path(
        'admin/<int:pk>/close-auction/',
        AdminCloseAuctionView.as_view(),
        name='admin-close-auction'
    ),
    path(
        'admin/<int:pk>/<str:action>/',
        AdminLotActionView.as_view(),
        name='admin-lot-action'
    ),
]
