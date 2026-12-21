from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Profile
from dryers.models import Dryer, DryerBooking
from lots.models import Lot

from .models import Notification


class NotificationModuleTests(APITestCase):
    def setUp(self):
        self.farmer = User.objects.create_user(
            username='notif_farmer',
            email='farmer@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.farmer, role='farmer', phone='9876543210')

        self.second_farmer = User.objects.create_user(
            username='notif_farmer2',
            email='farmer2@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.second_farmer, role='farmer', phone='9876543211')

        self.buyer1 = User.objects.create_user(
            username='notif_buyer1',
            email='buyer1@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.buyer1, role='buyer', phone='9123456781')

        self.buyer2 = User.objects.create_user(
            username='notif_buyer2',
            email='buyer2@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.buyer2, role='buyer', phone='9123456782')

        self.admin = User.objects.create_superuser(
            username='notif_admin',
            email='admin@elvora.test',
            password='AdminPassword123!',
        )

    def test_unauthenticated_requests_rejected(self):
        endpoints = [
            ('get', '/api/notifications/'),
            ('get', '/api/notifications/unread-count/'),
            ('post', '/api/notifications/1/read/'),
            ('post', '/api/notifications/read-all/'),
            ('delete', '/api/notifications/1/delete/'),
        ]
        for method, url in endpoints:
            resp = getattr(self.client, method)(url)
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED, f"Expected 401 on {url}")

    def test_no_notifications_emitted_if_transaction_rolls_back(self):
        with self.assertRaises(RuntimeError):
            with self.captureOnCommitCallbacks(execute=True):
                with transaction.atomic():
                    Lot.objects.create(
                        farmer=self.farmer,
                        lot_name='Rolled Back Lot',
                        quantity=Decimal('25.00'),
                        price_per_kg=Decimal('2100.00'),
                        harvest_date=date.today(),
                        moisture=Decimal('10.00'),
                        location='Kumily',
                        grade='Standard',
                    )
                    raise RuntimeError("Simulated DB rollback")

        self.assertEqual(Notification.objects.count(), 0)

    def test_lot_auction_and_payment_notifications_across_all_roles(self):
        # 1. Farmer submits two lots -> farmer + admin notifications
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.farmer)
            lot_payload = {
                'lot_name': 'Idukki Green Gold',
                'quantity': '80.00',
                'price_per_kg': '2500.00',
                'harvest_date': (date.today() - timedelta(days=2)).isoformat(),
                'moisture': '9.80',
                'location': 'Kumily',
                'grade': 'Premium',
            }
            create_resp = self.client.post('/api/lots/create/', lot_payload, format='json')
            self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
            lot_id = create_resp.data['id']

            reject_lot_resp = self.client.post(
                '/api/lots/create/',
                {**lot_payload, 'lot_name': 'Needs Rework Lot'},
                format='json',
            )
            self.assertEqual(reject_lot_resp.status_code, status.HTTP_201_CREATED)
            rejected_lot_id = reject_lot_resp.data['id']

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.farmer,
                event_type='lot_submitted',
                target_url='/my-lots',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin,
                event_type='admin_lot_pending',
                target_url='/admin-dashboard',
            ).exists()
        )

        # 2. Admin approves lot 1 (buyers alerted auction starting) & rejects lot 2
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.admin)
            app_resp = self.client.post(
                f'/api/lots/admin/{lot_id}/approve/',
                {'duration_hours': 24},
                format='json',
            )
            self.assertEqual(app_resp.status_code, status.HTTP_200_OK)

            rej_resp = self.client.post(
                f'/api/lots/admin/{rejected_lot_id}/reject/',
                {},
                format='json',
            )
            self.assertEqual(rej_resp.status_code, status.HTTP_200_OK)

        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='lot_approved').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='lot_rejected').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer1, event_type='auction_starting').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer2, event_type='auction_starting').exists())

        # 3. Bidding: buyer1 leads -> buyer2 outbids buyer1
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.buyer1)
            b1 = self.client.post(f'/api/lots/{lot_id}/bid/', {'amount': '2700.00'}, format='json')
            self.assertEqual(b1.status_code, status.HTTP_201_CREATED)

            self.client.force_authenticate(user=self.buyer2)
            b2 = self.client.post(f'/api/lots/{lot_id}/bid/', {'amount': '2950.00'}, format='json')
            self.assertEqual(b2.status_code, status.HTTP_201_CREATED)

        self.assertEqual(
            Notification.objects.filter(recipient=self.farmer, event_type='new_bid').count(),
            2,
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.buyer1, event_type='auction_outbid').exists()
        )

        # 4. Admin closes auction -> farmer completed, buyer2 wins + payment pending, buyer1 loses
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.admin)
            close_resp = self.client.post(f'/api/lots/admin/{lot_id}/close-auction/', {}, format='json')
            self.assertEqual(close_resp.status_code, status.HTTP_200_OK)

        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='auction_completed').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer2, event_type='auction_won').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer2, event_type='payment_pending').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer1, event_type='auction_lost').exists())

        # 5. Winning buyer submits payment -> farmer, buyer, admin notified
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.buyer2)
            pay_resp = self.client.post(
                '/api/payments/submit/',
                {'lot_id': lot_id, 'payment_method': 'upi', 'payer_reference': 'UPI-NOTIF-1'},
                format='json',
            )
            self.assertEqual(pay_resp.status_code, status.HTTP_201_CREATED)
            tx_id = pay_resp.data['transaction']['id']

        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='payment_submitted').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.buyer2, event_type='payment_submitted').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.admin, event_type='admin_payment_pending').exists())

        # 6. Admin verifies payment -> farmer and winning buyer get payment_verified
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.admin)
            ver_resp = self.client.post(
                f'/api/payments/admin/transactions/{tx_id}/verify/',
                {'action': 'approve', 'remarks': 'Verified OK'},
                format='json',
            )
            self.assertEqual(ver_resp.status_code, status.HTTP_200_OK)

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.farmer,
                event_type='payment_verified',
                target_url='/farmer-payments',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.buyer2,
                event_type='payment_verified',
                target_url='/buyer-payments',
            ).exists()
        )

    def test_dryer_registration_and_booking_notifications(self):
        # 1. Farmer registers dryer -> admin & owner notified
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.farmer)
            reg_resp = self.client.post(
                '/api/dryers/register/',
                {
                    'dryer_name': 'Malabar Solar Dryer',
                    'owner_name': 'Farmer One',
                    'contact_number': '9876543210',
                    'location': 'Kumily',
                    'dryer_type': 'Solar Thermal',
                    'max_capacity_kg': '300.00',
                    'operating_hours': '6 AM - 6 PM',
                    'charge_per_kg': '12.00',
                    'description': 'Clean cardamom dryer',
                },
                format='json',
            )
            self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
            dryer_id = reg_resp.data['id']

        self.assertTrue(Notification.objects.filter(recipient=self.admin, event_type='admin_dryer_pending').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='dryer_submitted').exists())

        # 2. Admin approves dryer -> owner notified
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.admin)
            app_resp = self.client.post(f'/api/dryers/admin/{dryer_id}/approve/', {}, format='json')
            self.assertEqual(app_resp.status_code, status.HTTP_200_OK)

        self.assertTrue(Notification.objects.filter(recipient=self.farmer, event_type='dryer_approved').exists())

        # 3. Second farmer requests bookings -> owner notified; owner approves, completes & rejects -> requester notified
        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.second_farmer)
            book_resp = self.client.post(
                '/api/dryers/bookings/create/',
                {
                    'dryer': dryer_id,
                    'booking_date': (date.today() + timedelta(days=2)).isoformat(),
                    'preferred_time': '09:30:00',
                    'quantity_kg': '50.00',
                    'contact_number': '9876543211',
                    'notes': 'Fresh harvest batch',
                },
                format='json',
            )
            self.assertEqual(book_resp.status_code, status.HTTP_201_CREATED)
            booking_id = book_resp.data['booking']['id']

            book_rej_resp = self.client.post(
                '/api/dryers/bookings/create/',
                {
                    'dryer': dryer_id,
                    'booking_date': (date.today() + timedelta(days=3)).isoformat(),
                    'preferred_time': '11:00:00',
                    'quantity_kg': '25.00',
                    'contact_number': '9876543211',
                    'notes': 'Extra batch',
                },
                format='json',
            )
            self.assertEqual(book_rej_resp.status_code, status.HTTP_201_CREATED)
            booking_rej_id = book_rej_resp.data['booking']['id']

        self.assertTrue(
            Notification.objects.filter(recipient=self.farmer, event_type='dryer_booking_requested').exists()
        )

        with self.captureOnCommitCallbacks(execute=True):
            self.client.force_authenticate(user=self.farmer)
            a1 = self.client.post(
                f'/api/dryers/bookings/{booking_id}/action/',
                {'action': 'approve', 'remarks': 'Slot confirmed'},
                format='json',
            )
            self.assertEqual(a1.status_code, status.HTTP_200_OK)

            a2 = self.client.post(
                f'/api/dryers/bookings/{booking_id}/action/',
                {'action': 'complete', 'remarks': 'Drying finished'},
                format='json',
            )
            self.assertEqual(a2.status_code, status.HTTP_200_OK)

            r1 = self.client.post(
                f'/api/dryers/bookings/{booking_rej_id}/action/',
                {'action': 'reject', 'remarks': 'Schedule full'},
                format='json',
            )
            self.assertEqual(r1.status_code, status.HTTP_200_OK)

        self.assertTrue(
            Notification.objects.filter(recipient=self.second_farmer, event_type='dryer_booking_approved').exists()
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.second_farmer, event_type='dryer_booking_completed').exists()
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.second_farmer, event_type='dryer_booking_rejected').exists()
        )

    def test_periodic_ending_soon_admin_actions_dedupe_isolation_and_crud(self):
        # Create approved lot ending in 2 hours and an overdue approved lot + pending lot
        with self.captureOnCommitCallbacks(execute=True):
            ending_lot = Lot.objects.create(
                farmer=self.farmer,
                lot_name='Closing Soon Lot',
                quantity=Decimal('50.00'),
                price_per_kg=Decimal('2200.00'),
                harvest_date=date.today() - timedelta(days=1),
                moisture=Decimal('10.20'),
                location='Vandanmedu',
                grade='Standard',
                status='approved',
                auction_end_time=timezone.now() + timedelta(hours=2),
            )
            overdue_lot = Lot.objects.create(
                farmer=self.farmer,
                lot_name='Overdue Unclosed Lot',
                quantity=Decimal('60.00'),
                price_per_kg=Decimal('2300.00'),
                harvest_date=date.today() - timedelta(days=2),
                moisture=Decimal('10.40'),
                location='Kattappana',
                grade='Premium',
                status='approved',
                auction_end_time=timezone.now() - timedelta(minutes=20),
            )
            pending_lot = Lot.objects.create(
                farmer=self.farmer,
                lot_name='Pending Queue Lot',
                quantity=Decimal('30.00'),
                price_per_kg=Decimal('1900.00'),
                harvest_date=date.today(),
                moisture=Decimal('10.50'),
                location='Kumily',
                grade='Standard',
                status='pending',
            )
            # Touch variables cleanly so lint/readability checks see purpose
            self.assertIsNotNone(ending_lot.id)
            self.assertIsNotNone(overdue_lot.id)
            self.assertIsNotNone(pending_lot.id)

        # Buyer polls unread count and notification list twice -> only ONE ending_soon notification
        self.client.force_authenticate(user=self.buyer1)
        uc1 = self.client.get('/api/notifications/unread-count/')
        self.assertEqual(uc1.status_code, status.HTTP_200_OK)
        list1 = self.client.get('/api/notifications/')
        list2 = self.client.get('/api/notifications/?category=auction&status=unread')
        self.assertEqual(list1.status_code, status.HTTP_200_OK)
        self.assertEqual(list2.status_code, status.HTTP_200_OK)

        ending_notifs = Notification.objects.filter(
            recipient=self.buyer1,
            event_type='auction_ending_soon',
        )
        self.assertEqual(ending_notifs.count(), 1)
        ending_id = ending_notifs.first().id

        # Admin polls -> receives overdue auction + pending digest without duplicates
        self.client.force_authenticate(user=self.admin)
        admin_list = self.client.get('/api/notifications/?category=admin')
        self.assertEqual(admin_list.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(recipient=self.admin, event_type='admin_overdue_auction').exists()
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.admin, event_type='admin_pending_actions').exists()
        )
        admin_first_id = admin_list.data['notifications'][0]['id']

        # Isolation: user cannot read or delete another user's notifications (even admin!)
        self.assertEqual(
            self.client.post(f'/api/notifications/{ending_id}/read/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f'/api/notifications/{ending_id}/delete/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.buyer1)
        self.assertEqual(
            self.client.post(f'/api/notifications/{admin_first_id}/read/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/notifications/999999/read/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Mark single read, filter read/unread, delete periodic notification (stays deleted on re-poll), read-all
        read_resp = self.client.post(f'/api/notifications/{ending_id}/read/')
        self.assertEqual(read_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(read_resp.data['notification']['is_read'])

        read_only = self.client.get('/api/notifications/?status=read')
        self.assertEqual(read_only.status_code, status.HTTP_200_OK)
        self.assertEqual(len(read_only.data['notifications']), 1)

        del_resp = self.client.delete(f'/api/notifications/{ending_id}/delete/')
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(Notification.objects.filter(pk=ending_id).exists())

        # Subsequent poll must NOT recreate deleted periodic notification
        self.client.get('/api/notifications/unread-count/')
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.buyer1,
                event_type='auction_ending_soon',
            ).exists()
        )

        # Mark all read for remaining buyer notifications
        read_all = self.client.post('/api/notifications/read-all/')
        self.assertEqual(read_all.status_code, status.HTTP_200_OK)
        self.assertEqual(read_all.data['unread_count'], 0)
