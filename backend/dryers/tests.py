import io
import tempfile
from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Profile
from .models import Dryer, DryerBooking


class DryerManagementModuleTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username='admin_dryer',
            email='admindryer@example.com',
            password='password123',
        )
        self.farmer_owner = User.objects.create_user(
            username='farmer_owner',
            email='owner@example.com',
            password='password123',
        )
        Profile.objects.create(
            user=self.farmer_owner,
            phone='9876543210',
            role='farmer',
        )

        self.farmer_booker = User.objects.create_user(
            username='farmer_booker',
            email='booker@example.com',
            password='password123',
        )
        Profile.objects.create(
            user=self.farmer_booker,
            phone='9876543211',
            role='farmer',
        )

        self.farmer_three = User.objects.create_user(
            username='farmer_three',
            email='farmer3@example.com',
            password='password123',
        )
        Profile.objects.create(
            user=self.farmer_three,
            phone='9876543212',
            role='farmer',
        )

        self.buyer = User.objects.create_user(
            username='buyer_user',
            email='buyer@example.com',
            password='password123',
        )
        Profile.objects.create(
            user=self.buyer,
            phone='9876543299',
            role='buyer',
        )

        self.valid_dryer_payload = {
            'dryer_name': 'Idukki Hills Biomass Dryer',
            'owner_name': 'Thomas Mathew',
            'contact_number': '+91 9876543210',
            'location': 'Kumily, Idukki',
            'dryer_type': 'Biomass / Firewood Dryer',
            'max_capacity_kg': '500.00',
            'operating_hours': '06:00 AM - 09:00 PM',
            'charge_per_kg': '25.00',
            'description': 'High airflow multi-tray cardamom dryer.',
        }

    def _sample_image(self, name='dryer.png'):
        buf = io.BytesIO()
        Image.new('RGB', (120, 80), color=(49, 93, 61)).save(buf, format='PNG')
        buf.seek(0)
        return SimpleUploadedFile(name, buf.read(), content_type='image/png')

    def test_permissions_and_role_isolation(self):
        # Unauthenticated requests must be rejected
        self.assertEqual(
            self.client.get('/api/dryers/available/').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post('/api/dryers/register/', self.valid_dryer_payload).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Buyers cannot register, browse, or book dryers
        self.client.force_authenticate(user=self.buyer)
        self.assertEqual(
            self.client.post('/api/dryers/register/', self.valid_dryer_payload).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get('/api/dryers/available/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get('/api/dryers/admin/all/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Farmers cannot access admin dryer management endpoints
        self.client.force_authenticate(user=self.farmer_owner)
        self.assertEqual(
            self.client.get('/api/dryers/admin/all/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Client cannot spoof status='approved' during registration
        spoofed = {**self.valid_dryer_payload, 'status': 'approved'}
        reg_res = self.client.post('/api/dryers/register/', spoofed, format='json')
        self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(reg_res.data['status'], 'pending')
        self.assertEqual(reg_res.data['owner'], self.farmer_owner.id)

        dryer_id = reg_res.data['id']
        # Farmer cannot self-approve via admin action endpoint
        self.assertEqual(
            self.client.post(f'/api/dryers/admin/{dryer_id}/approve/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_dryer_registration_validation(self):
        self.client.force_authenticate(user=self.farmer_owner)

        bad_capacity = {**self.valid_dryer_payload, 'max_capacity_kg': '0'}
        self.assertEqual(
            self.client.post('/api/dryers/register/', bad_capacity, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        bad_charge = {**self.valid_dryer_payload, 'charge_per_kg': '-10'}
        self.assertEqual(
            self.client.post('/api/dryers/register/', bad_charge, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        bad_phone = {**self.valid_dryer_payload, 'contact_number': '123'}
        self.assertEqual(
            self.client.post('/api/dryers/register/', bad_phone, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_full_admin_approval_browse_and_record_management(self):
        with tempfile.TemporaryDirectory() as media_dir, override_settings(MEDIA_ROOT=media_dir):
            self.client.force_authenticate(user=self.farmer_owner)
            payload1 = {**self.valid_dryer_payload, 'image': self._sample_image('kumily.png')}
            r1 = self.client.post('/api/dryers/register/', payload1, format='multipart')
            self.assertEqual(r1.status_code, status.HTTP_201_CREATED)
            dryer1_id = r1.data['id']

            payload2 = {
                **self.valid_dryer_payload,
                'dryer_name': 'Munnar Electric Dryer',
                'location': 'Munnar, Idukki',
                'dryer_type': 'Electric Dryer',
                'max_capacity_kg': '300.00',
                'charge_per_kg': '30.00',
            }
            r2 = self.client.post('/api/dryers/register/', payload2, format='json')
            self.assertEqual(r2.status_code, status.HTTP_201_CREATED)
            dryer2_id = r2.data['id']

            # Before approval, Available Dryers is empty
            self.client.force_authenticate(user=self.farmer_booker)
            avail_before = self.client.get('/api/dryers/available/')
            self.assertEqual(avail_before.status_code, status.HTTP_200_OK)
            self.assertEqual(len(avail_before.data), 0)

            # Admin views pending and approves dryer1, rejects dryer2
            self.client.force_authenticate(user=self.admin)
            all_res = self.client.get('/api/dryers/admin/all/')
            self.assertEqual(len(all_res.data), 2)
            pending_res = self.client.get('/api/dryers/admin/all/?status=pending')
            self.assertEqual(len(pending_res.data), 2)

            approve_res = self.client.post(f'/api/dryers/admin/{dryer1_id}/approve/')
            self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
            self.assertEqual(approve_res.data['dryer']['status'], 'approved')

            reject_res = self.client.post(
                f'/api/dryers/admin/{dryer2_id}/reject/',
                {'admin_remarks': 'Please confirm voltage specifications.'},
                format='json',
            )
            self.assertEqual(reject_res.status_code, status.HTTP_200_OK)
            self.assertEqual(reject_res.data['dryer']['status'], 'rejected')

            # Available Dryers shows ONLY approved dryer1
            self.client.force_authenticate(user=self.farmer_booker)
            avail_after = self.client.get('/api/dryers/available/')
            self.assertEqual(len(avail_after.data), 1)
            self.assertEqual(avail_after.data[0]['id'], dryer1_id)

            # Search and location filters work
            self.assertEqual(
                len(self.client.get('/api/dryers/available/?location=Kumily').data),
                1,
            )
            self.assertEqual(
                len(self.client.get('/api/dryers/available/?location=Munnar').data),
                0,
            )
            self.assertEqual(
                len(self.client.get('/api/dryers/available/?search=Biomass').data),
                1,
            )

            # Admin manages dryer record (update price + mark inactive hides from available)
            self.client.force_authenticate(user=self.admin)
            patch_res = self.client.patch(
                f'/api/dryers/admin/{dryer1_id}/',
                {'charge_per_kg': '28.50', 'is_active': False},
                format='json',
            )
            self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
            self.assertEqual(patch_res.data['dryer']['charge_per_kg'], '28.50')

            self.client.force_authenticate(user=self.farmer_booker)
            self.assertEqual(len(self.client.get('/api/dryers/available/').data), 0)

            # Farmer owner edits rejected dryer2 -> returns to pending
            self.client.force_authenticate(user=self.farmer_owner)
            owner_patch = self.client.patch(
                f'/api/dryers/{dryer2_id}/',
                {'description': 'Updated 3-phase power chamber specifications.'},
                format='json',
            )
            self.assertEqual(owner_patch.status_code, status.HTTP_200_OK)
            self.assertEqual(owner_patch.data['dryer']['status'], 'pending')

            # Admin deletes dryer2
            self.client.force_authenticate(user=self.admin)
            del_res = self.client.delete(f'/api/dryers/admin/{dryer2_id}/')
            self.assertEqual(del_res.status_code, status.HTTP_200_OK)
            self.assertFalse(Dryer.objects.filter(pk=dryer2_id).exists())

    def test_booking_validation_capacity_permissions_and_lifecycle(self):
        dryer = Dryer.objects.create(
            owner=self.farmer_owner,
            dryer_name='Vandanmedu Solar Dryer',
            owner_name='Thomas Mathew',
            contact_number='9876543210',
            location='Vandanmedu, Idukki',
            dryer_type='Solar Hybrid Dryer',
            max_capacity_kg=Decimal('500.00'),
            operating_hours='07:00 AM - 07:00 PM',
            charge_per_kg=Decimal('20.00'),
            status='approved',
            is_active=True,
        )
        pending_dryer = Dryer.objects.create(
            owner=self.farmer_owner,
            dryer_name='Unapproved Dryer',
            owner_name='Thomas Mathew',
            contact_number='9876543210',
            location='Nedumkandam',
            dryer_type='Electric Dryer',
            max_capacity_kg=Decimal('200.00'),
            operating_hours='08:00 AM - 06:00 PM',
            charge_per_kg=Decimal('22.00'),
            status='pending',
            is_active=True,
        )

        future_date = (date.today() + timedelta(days=3)).isoformat()
        past_date = (date.today() - timedelta(days=1)).isoformat()

        # Owner cannot book their own dryer
        self.client.force_authenticate(user=self.farmer_owner)
        self_book = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '09:00',
                'quantity_kg': '100.00',
                'contact_number': '9876543210',
            },
            format='json',
        )
        self.assertEqual(self_book.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.farmer_booker)

        # Cannot book pending dryer
        pending_book = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': pending_dryer.id,
                'booking_date': future_date,
                'preferred_time': '09:00',
                'quantity_kg': '50.00',
                'contact_number': '9876543211',
            },
            format='json',
        )
        self.assertEqual(pending_book.status_code, status.HTTP_400_BAD_REQUEST)

        # Past date rejected
        past_book = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': past_date,
                'preferred_time': '09:00',
                'quantity_kg': '100.00',
                'contact_number': '9876543211',
            },
            format='json',
        )
        self.assertEqual(past_book.status_code, status.HTTP_400_BAD_REQUEST)

        # Quantity exceeding dryer capacity rejected
        over_cap = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '09:00',
                'quantity_kg': '650.00',
                'contact_number': '9876543211',
            },
            format='json',
        )
        self.assertEqual(over_cap.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid bookings submitted by two different farmers on same date (350 kg + 250 kg)
        b1_res = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '09:30',
                'quantity_kg': '350.00',
                'contact_number': '9876543211',
                'notes': 'Fresh harvest, high moisture.',
            },
            format='json',
        )
        self.assertEqual(b1_res.status_code, status.HTTP_201_CREATED)
        b1_id = b1_res.data['booking']['id']
        self.assertEqual(b1_res.data['booking']['status'], 'pending')
        self.assertEqual(b1_res.data['booking']['total_estimated_charge'], '7000.00')

        self.client.force_authenticate(user=self.farmer_three)
        b2_res = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '11:00',
                'quantity_kg': '250.00',
                'contact_number': '9876543212',
            },
            format='json',
        )
        self.assertEqual(b2_res.status_code, status.HTTP_201_CREATED)
        b2_id = b2_res.data['booking']['id']

        # Unauthorized farmer cannot approve/reject booking
        self.assertEqual(
            self.client.post(
                f'/api/dryers/bookings/{b1_id}/action/',
                {'action': 'approve'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Dryer owner approves b1 (350 / 500 kg used)
        self.client.force_authenticate(user=self.farmer_owner)
        incoming = self.client.get('/api/dryers/bookings/owner-bookings/')
        self.assertEqual(len(incoming.data), 2)

        app1 = self.client.post(
            f'/api/dryers/bookings/{b1_id}/action/',
            {'action': 'approve', 'remarks': 'Confirmed morning slot.'},
            format='json',
        )
        self.assertEqual(app1.status_code, status.HTTP_200_OK)
        self.assertEqual(app1.data['booking']['status'], 'approved')

        # Approving b2 (250 kg) exceeds daily capacity (350 + 250 = 600 > 500) -> 400
        app2_overflow = self.client.post(
            f'/api/dryers/bookings/{b2_id}/action/',
            {'action': 'approve'},
            format='json',
        )
        self.assertEqual(app2_overflow.status_code, status.HTTP_400_BAD_REQUEST)

        # Owner rejects b2 -> rejected
        rej2 = self.client.post(
            f'/api/dryers/bookings/{b2_id}/action/',
            {'action': 'reject', 'remarks': 'Slot capacity full for selected date.'},
            format='json',
        )
        self.assertEqual(rej2.status_code, status.HTTP_200_OK)
        self.assertEqual(rej2.data['booking']['status'], 'rejected')

        # Remaining available capacity on future_date is 150 kg
        self.client.force_authenticate(user=self.farmer_three)
        avail_date = self.client.get(f'/api/dryers/available/?date={future_date}')
        self.assertEqual(avail_date.data[0]['available_capacity_for_date'], '150.00')

        too_much = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '14:00',
                'quantity_kg': '200.00',
                'contact_number': '9876543212',
            },
            format='json',
        )
        self.assertEqual(too_much.status_code, status.HTTP_400_BAD_REQUEST)

        fits_ok = self.client.post(
            '/api/dryers/bookings/create/',
            {
                'dryer': dryer.id,
                'booking_date': future_date,
                'preferred_time': '14:00',
                'quantity_kg': '150.00',
                'contact_number': '9876543212',
            },
            format='json',
        )
        self.assertEqual(fits_ok.status_code, status.HTTP_201_CREATED)
        b3_id = fits_ok.data['booking']['id']

        # Other user cannot cancel b3
        self.client.force_authenticate(user=self.farmer_booker)
        self.assertEqual(
            self.client.post(
                f'/api/dryers/bookings/{b3_id}/action/',
                {'action': 'cancel'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Requester farmer_three cancels b3 -> cancelled
        self.client.force_authenticate(user=self.farmer_three)
        can3 = self.client.post(
            f'/api/dryers/bookings/{b3_id}/action/',
            {'action': 'cancel'},
            format='json',
        )
        self.assertEqual(can3.status_code, status.HTTP_200_OK)
        self.assertEqual(can3.data['booking']['status'], 'cancelled')

        # Dryer owner marks approved booking b1 as completed -> completed
        self.client.force_authenticate(user=self.farmer_owner)
        comp1 = self.client.post(
            f'/api/dryers/bookings/{b1_id}/action/',
            {'action': 'complete'},
            format='json',
        )
        self.assertEqual(comp1.status_code, status.HTTP_200_OK)
        self.assertEqual(comp1.data['booking']['status'], 'completed')

        # Confirm all 5 booking statuses exist cleanly across workflow
        statuses = set(DryerBooking.objects.values_list('status', flat=True))
        self.assertEqual(statuses, {'completed', 'rejected', 'cancelled'})
