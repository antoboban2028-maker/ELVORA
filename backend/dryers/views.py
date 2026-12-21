from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Dryer, DryerBooking
from .serializers import (
    AdminDryerManageSerializer,
    DryerBookingSerializer,
    DryerSerializer,
)


def _has_farmer_access(user) -> bool:
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    profile = getattr(user, 'profile', None)
    return bool(profile and profile.role == 'farmer')


def _require_farmer(user, message: str = "Only registered farmer accounts can perform this action."):
    if not _has_farmer_access(user):
        raise PermissionDenied(message)


class DryerRegisterView(generics.CreateAPIView):
    """Allow logged-in farmers to register a new cardamom dryer (submitted as pending)."""

    serializer_class = DryerSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def perform_create(self, serializer):
        _require_farmer(
            self.request.user,
            "Only farmer accounts can register cardamom dryers.",
        )
        serializer.save(owner=self.request.user, status='pending')


class MyDryersView(generics.ListAPIView):
    """List dryers registered by the authenticated farmer."""

    serializer_class = DryerSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        _require_farmer(
            self.request.user,
            "Only farmer accounts can view registered dryers.",
        )
        return (
            Dryer.objects.filter(owner=self.request.user)
            .select_related('owner')
            .prefetch_related('bookings')
            .order_by('-created_at')
        )


class AvailableDryersView(generics.ListAPIView):
    """Browse approved and active dryers with optional search, location, type, and date filters."""

    serializer_class = DryerSerializer
    permission_classes = [IsAuthenticated]

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        raw_date = self.request.query_params.get('date', '').strip()
        if raw_date:
            parsed = parse_date(raw_date)
            if parsed:
                ctx['target_date'] = parsed
        return ctx

    def get_queryset(self):
        _require_farmer(
            self.request.user,
            "Only farmer accounts can browse available dryers.",
        )
        queryset = (
            Dryer.objects.filter(status='approved', is_active=True)
            .select_related('owner')
            .prefetch_related('bookings')
            .order_by('-created_at')
        )

        params = self.request.query_params
        search = params.get('search', '').strip()
        location = params.get('location', '').strip()
        dryer_type = params.get('dryer_type', '').strip()

        if search:
            queryset = queryset.filter(
                Q(dryer_name__icontains=search)
                | Q(owner_name__icontains=search)
                | Q(dryer_type__icontains=search)
                | Q(location__icontains=search)
                | Q(description__icontains=search)
            )

        if location:
            queryset = queryset.filter(location__icontains=location)

        if dryer_type:
            queryset = queryset.filter(dryer_type__icontains=dryer_type)

        return queryset


class DryerDetailManageView(APIView):
    """Retrieve approved/owned dryer details or allow owner to edit/delete non-approved dryers."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, pk):
        dryer = get_object_or_404(
            Dryer.objects.select_related('owner').prefetch_related('bookings'),
            pk=pk,
        )
        if not request.user.is_superuser:
            _require_farmer(request.user, "Only farmers and admins can inspect dryers.")
            is_owner = dryer.owner_id == request.user.id
            if not is_owner and (dryer.status != 'approved' or not dryer.is_active):
                return Response(
                    {"error": "You do not have permission to view this dryer."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        return Response(DryerSerializer(dryer, context={'request': request}).data)

    def patch(self, request, pk):
        dryer = get_object_or_404(Dryer, pk=pk)
        if dryer.owner_id != request.user.id and not request.user.is_superuser:
            return Response(
                {"error": "You can only edit your own registered dryers."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not request.user.is_superuser and dryer.status == 'approved':
            return Response(
                {"error": "Approved dryers cannot be edited directly. Contact an administrator to modify records."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = DryerSerializer(
            dryer,
            data=request.data,
            partial=True,
            context={'request': request},
        )
        if serializer.is_valid():
            # Resubmitting a rejected dryer places it back in admin review queue.
            extra = {'status': 'pending', 'admin_remarks': ''} if dryer.status == 'rejected' and not request.user.is_superuser else {}
            serializer.save(**extra)
            return Response({
                "message": "Dryer details updated successfully.",
                "dryer": DryerSerializer(dryer, context={'request': request}).data,
            })
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def delete(self, request, pk):
        dryer = get_object_or_404(Dryer, pk=pk)
        if dryer.owner_id != request.user.id and not request.user.is_superuser:
            return Response(
                {"error": "You can only delete your own registered dryers."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not request.user.is_superuser and dryer.bookings.filter(status__in=['pending', 'approved']).exists():
            return Response(
                {"error": "Cannot delete a dryer with active pending or approved bookings."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        name = dryer.dryer_name
        dryer.delete()
        return Response({"message": f"Dryer '{name}' deleted successfully."})


class DryerBookingCreateView(APIView):
    """Allow farmers to submit a dryer booking request against an approved dryer."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        _require_farmer(
            request.user,
            "Only farmer accounts can request dryer bookings.",
        )

        dryer_id = request.data.get('dryer')
        if not dryer_id:
            return Response(
                {"error": "Please select a dryer to book."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            dryer_pk = int(dryer_id)
        except (TypeError, ValueError):
            return Response(
                {"error": "Invalid dryer selection."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            dryer = Dryer.objects.select_for_update().filter(pk=dryer_pk).first()
            if not dryer:
                return Response(
                    {"error": "Selected dryer not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if dryer.owner_id == request.user.id:
                return Response(
                    {"error": "You cannot request a booking on your own dryer."},
                    status=status.HTTP_403_FORBIDDEN,
                )

            serializer = DryerBookingSerializer(
                data=request.data,
                context={'request': request},
            )
            if serializer.is_valid():
                booking = serializer.save(farmer=request.user, status='pending')
                return Response(
                    {
                        "message": f"Booking request submitted for {dryer.dryer_name}.",
                        "booking": DryerBookingSerializer(
                            booking,
                            context={'request': request},
                        ).data,
                    },
                    status=status.HTTP_201_CREATED,
                )
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class MyDryerBookingsView(generics.ListAPIView):
    """List booking requests submitted by the logged-in farmer."""

    serializer_class = DryerBookingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        _require_farmer(
            self.request.user,
            "Only farmer accounts can view dryer bookings.",
        )
        return (
            DryerBooking.objects.filter(farmer=self.request.user)
            .select_related('dryer', 'dryer__owner', 'farmer')
            .order_by('-booking_date', '-created_at')
        )


class OwnerDryerBookingsView(generics.ListAPIView):
    """List incoming booking requests for dryers owned by the logged-in farmer."""

    serializer_class = DryerBookingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        _require_farmer(
            self.request.user,
            "Only farmer accounts can manage dryer booking requests.",
        )
        queryset = (
            DryerBooking.objects.filter(dryer__owner=self.request.user)
            .select_related('dryer', 'dryer__owner', 'farmer')
            .order_by('-booking_date', '-created_at')
        )
        status_filter = self.request.query_params.get('status', '').strip().lower()
        if status_filter and status_filter != 'all':
            queryset = queryset.filter(status=status_filter)
        return queryset


class DryerBookingActionView(APIView):
    """Handle state transitions on a dryer booking (approve/reject/complete by owner; cancel by requester)."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        action = str(request.data.get('action', '')).strip().lower()
        remarks = str(request.data.get('remarks', '')).strip()
        if action not in ('approve', 'reject', 'complete', 'cancel'):
            return Response(
                {"error": "Invalid action. Allowed actions: approve, reject, complete, cancel."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            booking = get_object_or_404(
                DryerBooking.objects.select_for_update().select_related('dryer', 'farmer'),
                pk=pk,
            )
            dryer = Dryer.objects.select_for_update().get(pk=booking.dryer_id)

            if action == 'cancel':
                if booking.farmer_id != request.user.id:
                    return Response(
                        {"error": "Only the farmer who requested this booking can cancel it."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if booking.status not in ('pending', 'approved'):
                    return Response(
                        {"error": f"Cannot cancel a booking that is already {booking.get_status_display()}."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                booking.status = 'cancelled'
                booking.save(update_fields=['status', 'updated_at'])
                msg = "Booking request cancelled."
            else:
                if dryer.owner_id != request.user.id:
                    return Response(
                        {"error": "Only the dryer owner can manage booking requests for this dryer."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

                if action == 'approve':
                    if booking.status != 'pending':
                        return Response(
                            {"error": "Only pending booking requests can be approved."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if dryer.status != 'approved' or not dryer.is_active:
                        return Response(
                            {"error": "Dryer is not currently approved and active."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if booking.booking_date < timezone.localdate():
                        return Response(
                            {"error": "Cannot approve a booking whose date is in the past."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    used = DryerBooking.objects.filter(
                        dryer=dryer,
                        booking_date=booking.booking_date,
                        status='approved',
                    ).exclude(pk=booking.pk).aggregate(
                        total=Coalesce(Sum('quantity_kg'), Decimal('0.00'))
                    )['total']
                    if used + booking.quantity_kg > dryer.max_capacity_kg:
                        remaining = max(Decimal('0.00'), dryer.max_capacity_kg - used)
                        return Response(
                            {
                                "error": (
                                    f"Approving this booking exceeds dryer capacity ({dryer.max_capacity_kg} kg) "
                                    f"for {booking.booking_date}. Remaining available: {remaining.quantize(Decimal('0.01'))} kg."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    booking.status = 'approved'
                    if remarks:
                        booking.owner_remarks = remarks
                    booking.save(update_fields=['status', 'owner_remarks', 'updated_at'])
                    msg = f"Booking for {booking.farmer.username} ({booking.quantity_kg} kg) approved."

                elif action == 'reject':
                    if booking.status != 'pending':
                        return Response(
                            {"error": "Only pending booking requests can be rejected."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    booking.status = 'rejected'
                    if remarks:
                        booking.owner_remarks = remarks
                    booking.save(update_fields=['status', 'owner_remarks', 'updated_at'])
                    msg = f"Booking for {booking.farmer.username} rejected."

                else:  # complete
                    if booking.status != 'approved':
                        return Response(
                            {"error": "Only approved bookings can be marked as completed."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    booking.status = 'completed'
                    if remarks:
                        booking.owner_remarks = remarks
                    booking.save(update_fields=['status', 'owner_remarks', 'updated_at'])
                    msg = f"Booking for {booking.farmer.username} marked as completed."

        return Response({
            "message": msg,
            "booking": DryerBookingSerializer(booking, context={'request': request}).data,
        })


class AdminDryersListView(generics.ListAPIView):
    """Admin: list all registered dryers across pending, approved, and rejected states."""

    serializer_class = AdminDryerManageSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        queryset = (
            Dryer.objects.all()
            .select_related('owner')
            .prefetch_related('bookings')
            .order_by('-created_at')
        )
        status_filter = self.request.query_params.get('status', '').strip().lower()
        if status_filter and status_filter != 'all':
            queryset = queryset.filter(status=status_filter)
        return queryset


class AdminDryerDetailManageView(APIView):
    """Admin: inspect, edit, toggle active state, or delete any registered dryer record."""

    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request, pk):
        dryer = get_object_or_404(
            Dryer.objects.select_related('owner').prefetch_related('bookings'),
            pk=pk,
        )
        return Response(
            AdminDryerManageSerializer(dryer, context={'request': request}).data
        )

    def patch(self, request, pk):
        dryer = get_object_or_404(Dryer, pk=pk)
        serializer = AdminDryerManageSerializer(
            dryer,
            data=request.data,
            partial=True,
            context={'request': request},
        )
        if serializer.is_valid():
            serializer.save()
            return Response({
                "message": f"Dryer '{dryer.dryer_name}' record updated successfully.",
                "dryer": AdminDryerManageSerializer(dryer, context={'request': request}).data,
            })
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def delete(self, request, pk):
        dryer = get_object_or_404(Dryer, pk=pk)
        dryer_name = dryer.dryer_name
        dryer.delete()
        return Response({"message": f"Dryer '{dryer_name}' record deleted permanently."})


class AdminDryerActionView(APIView):
    """Admin: approve or reject a dryer registration."""

    permission_classes = [IsAdminUser]

    def post(self, request, pk, action):
        dryer = get_object_or_404(Dryer, pk=pk)
        if action not in ('approve', 'reject'):
            return Response(
                {"error": "Invalid action. Allowed actions: approve, reject."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        remarks = str(request.data.get('admin_remarks', '')).strip()
        if action == 'approve':
            dryer.status = 'approved'
            dryer.is_active = True
            if remarks:
                dryer.admin_remarks = remarks
            dryer.save(update_fields=['status', 'is_active', 'admin_remarks', 'updated_at'])
            msg = f"Dryer '{dryer.dryer_name}' approved and published to Available Dryers."
        else:
            dryer.status = 'rejected'
            if remarks:
                dryer.admin_remarks = remarks
            dryer.save(update_fields=['status', 'admin_remarks', 'updated_at'])
            msg = f"Dryer '{dryer.dryer_name}' rejected."

        return Response({
            "message": msg,
            "dryer": AdminDryerManageSerializer(dryer, context={'request': request}).data,
        })
