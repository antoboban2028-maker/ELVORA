
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static

from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

urlpatterns = [
    path('admin/', admin.site.urls),

    path('api/accounts/', include('accounts.urls')),
    path('api/accounts/login/', TokenObtainPairView.as_view(), name='login'),
    path('api/accounts/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),

    path('api/lots/', include('lots.urls')),
    path('api/dryers/', include('dryers.urls')),
    path('api/price-prediction/', include('price_prediction.urls')),
    path('api/payments/', include('payments.urls')),
    path('api/notifications/', include('notifications.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
