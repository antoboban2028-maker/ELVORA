
from rest_framework import generics
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.response import Response
from .serializers import RegisterSerializer
from .models import Profile
from django.contrib.auth.models import User
from rest_framework.permissions import IsAdminUser

class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]


class ProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.is_superuser:
            return Response({
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "phone": "",
                "role": "admin",
            })

        profile = Profile.objects.filter(user=user).first()
        if not profile:
            return Response(
                {"error": "Profile not found for this user."},
                status=404
            )

        return Response({
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "phone": profile.phone,
            "role": profile.role,
        })


class AdminUsersView(generics.ListAPIView):
    permission_classes = [IsAdminUser]

    def list(self, request, *args, **kwargs):
        users = User.objects.filter(
            is_superuser=False
        ).select_related('profile').order_by('-date_joined')

        data = []

        for user in users:
            profile = getattr(user, 'profile', None)
            data.append({
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "phone": profile.phone if profile else "",
                "role": profile.role if profile else "unknown",
                "date_joined": user.date_joined,
            })

        return Response(data)


class AdminDeleteUserView(APIView):
    permission_classes = [IsAdminUser]

    def delete(self, request, pk):
        if request.user.pk == pk:
            return Response(
                {"error": "Cannot delete your own admin account."},
                status=400
            )

        user = User.objects.filter(
            pk=pk,
            is_superuser=False
        ).first()

        if not user:
            return Response(
                {"error": "User not found"},
                status=404
            )

        username = user.username
        user.delete()

        return Response({
            "message": f"{username} deleted successfully"
        })
