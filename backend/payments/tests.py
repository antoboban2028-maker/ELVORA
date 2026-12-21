from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Profile
from lots.models import Bid, Lot

from .models import PaymentTransaction


class PaymentModuleAPITests(APITestCase):
    def setUp(self):
        # Create farmers
        self.farmer = User.objects.create_user(
            username='farmer_one',
            email='farmer1@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.farmer, role='farmer', phone='9876543210')

        self.other_farmer = User.objects.create_user(
            username='farmer_two',
            email='farmer2@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.other_farmer, role='farmer', phone='9876500000')

        # Create buyers
        self.buyer = User.objects.create_user(
            username='buyer_winner',
            email='winner@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.buyer, role='buyer', phone='9123456780')

        self.other_buyer = User.objects.create_user(
            username='buyer_other',
            email='otherbuyer@elvora.test',
            password='Password123!',
        )
        Profile.objects.create(user=self.other_buyer, role='buyer', phone='9123400000')

        # Create superuser admin
        self.admin = User.objects.create_superuser(
            username='admin_user',
            email='admin@elvora.test',
            password='AdminPassword123!',
        )

        # Sold lot 1 won by self.buyer
        self.sold_lot = Lot.objects.create(
            farmer=self.farmer,
            lot_name='Idukki Bold 8mm',
            quantity=Decimal('100.00'),
            price_per_kg=Decimal('2500.00'),
            harvest_date=date.today() - timedelta(days=3),
            moisture=Decimal('10.20'),
            location='Kumily',
            grade='Premium',
            status='sold',
            auction_end_time=timezone.now() - timedelta(hours=2),
            winner=self.buyer,
            winning_bid=Decimal('3200.00'),
            payment_status='pending_payment',
            closed_at=timezone.now() - timedelta(hours=2),
        )
        self.losing_bid = Bid.objects.create(
            lot=self.sold_lot,
            buyer=self.other_buyer,
            amount=Decimal('2900.00'),
        )
        self.winning_bid = Bid.objects.create(
            lot=self.sold_lot,
            buyer=self.buyer,
            amount=Decimal('3200.00'),
        )

        # Sold lot 2 (different farmer & winner for isolation/filter tests)
        self.other_sold_lot = Lot.objects.create(
            farmer=self.other_farmer,
            lot_name='Vandanmedu Reserve',
            quantity=Decimal('50.00'),
            price_per_kg=Decimal('2000.00'),
            harvest_date=date.today() - timedelta(days=4),
            moisture=Decimal('11.00'),
            location='Vandanmedu',
            grade='Standard',
            status='sold',
            auction_end_time=timezone.now() - timedelta(hours=1),
            winner=self.other_buyer,
            winning_bid=Decimal('2400.00'),
            payment_status='pending_payment',
            closed_at=timezone.now() - timedelta(hours=1),
        )
        self.other_winning_bid = Bid.objects.create(
            lot=self.other_sold_lot,
            buyer=self.other_buyer,
            amount=Decimal('2400.00'),
        )

        # Active approved (unsold) lot
        self.open_lot = Lot.objects.create(
            farmer=self.farmer,
            lot_name='Open Auction Lot',
            quantity=Decimal('40.00'),
            price_per_kg=Decimal('2200.00'),
            harvest_date=date.today() - timedelta(days=1),
            moisture=Decimal('10.50'),
            location='Kattappana',
            grade='Standard',
            status='approved',
            auction_end_time=timezone.now() + timedelta(hours=6),
            payment_status='not_applicable',
        )

    def test_unauthenticated_requests_rejected(self):
        endpoints = [
            ('get', '/api/payments/buyer/', None),
            ('post', '/api/payments/submit/', {'lot_id': self.sold_lot.id, 'payment_method': 'upi'}),
            ('get', '/api/payments/farmer/', None),
            ('get', '/api/payments/transactions/1/', None),
            ('get', '/api/payments/admin/transactions/', None),
            ('post', '/api/payments/admin/transactions/1/verify/', {'action': 'approve'}),
        ]
        for method, url, data in endpoints:
            resp = getattr(self.client, method)(url, data, format='json')
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED, f"Expected 401 on {url}")

    def test_role_based_access_restrictions(self):
        # Farmer cannot access buyer endpoints or admin endpoints
        self.client.force_authenticate(user=self.farmer)
        self.assertEqual(self.client.get('/api/payments/buyer/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post('/api/payments/submit/', {'lot_id': self.sold_lot.id, 'payment_method': 'upi'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.get('/api/payments/admin/transactions/').status_code, status.HTTP_403_FORBIDDEN)

        # Buyer cannot access farmer history or admin endpoints
        self.client.force_authenticate(user=self.buyer)
        self.assertEqual(self.client.get('/api/payments/farmer/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/payments/admin/transactions/').status_code, status.HTTP_403_FORBIDDEN)

    def test_buyer_only_winner_and_sold_lot_can_submit(self):
        # Losing/other buyer cannot submit payment for buyer_winner's lot
        self.client.force_authenticate(user=self.other_buyer)
        resp_wrong_buyer = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.sold_lot.id, 'payment_method': 'upi', 'payer_reference': 'SIM-OTHER'},
            format='json',
        )
        self.assertEqual(resp_wrong_buyer.status_code, status.HTTP_403_FORBIDDEN)

        # Winner cannot pay for an open unsold lot
        self.client.force_authenticate(user=self.buyer)
        resp_unsold = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.open_lot.id, 'payment_method': 'upi', 'payer_reference': 'SIM-OPEN'},
            format='json',
        )
        self.assertEqual(resp_unsold.status_code, status.HTTP_400_BAD_REQUEST)

    def test_sensitive_payment_credentials_are_rejected(self):
        self.client.force_authenticate(user=self.buyer)

        # Reject disallowed credential keys in payload
        for bad_key in ['card_number', 'upi_pin', 'password', 'bank_account', 'cvv', 'ifsc']:
            resp = self.client.post(
                '/api/payments/submit/',
                {
                    'lot_id': self.sold_lot.id,
                    'payment_method': 'upi',
                    'payer_reference': 'SIM-REF-101',
                    bad_key: '1234',
                },
                format='json',
            )
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST, f"Expected 400 for key {bad_key}")

        # Reject long card/bank account digit sequence in payer_reference
        resp_digits = self.client.post(
            '/api/payments/submit/',
            {
                'lot_id': self.sold_lot.id,
                'payment_method': 'bank_transfer',
                'payer_reference': '4111-1111-1111-1111',
            },
            format='json',
        )
        self.assertEqual(resp_digits.status_code, status.HTTP_400_BAD_REQUEST)

        # Reject explicit sensitive keywords in payer_reference
        resp_keyword = self.client.post(
            '/api/payments/submit/',
            {
                'lot_id': self.sold_lot.id,
                'payment_method': 'upi',
                'payer_reference': 'My UPI PIN 9988',
            },
            format='json',
        )
        self.assertEqual(resp_keyword.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(PaymentTransaction.objects.count(), 0)

    def test_buyer_submit_duplicate_prevention_and_db_constraint(self):
        self.client.force_authenticate(user=self.buyer)

        # Check overview before payment
        overview_before = self.client.get('/api/payments/buyer/')
        self.assertEqual(overview_before.status_code, status.HTTP_200_OK)
        self.assertEqual(overview_before.data['summary']['won_lots_count'], 1)
        self.assertEqual(overview_before.data['summary']['awaiting_submission_count'], 1)
        self.assertEqual(overview_before.data['summary']['total_pending_amount'], '320000.00')
        self.assertEqual(overview_before.data['won_lots'][0]['farmer_phone'], '9876543210')

        # Submit with display-style method name + spoofed amount (server must compute 3200 * 100)
        submit_resp = self.client.post(
            '/api/payments/submit/',
            {
                'lot_id': self.sold_lot.id,
                'payment_method': 'Bank Transfer',
                'payer_reference': 'NEFT-SIM-2026-01',
                'amount': '1.00',
            },
            format='json',
        )
        self.assertEqual(submit_resp.status_code, status.HTTP_201_CREATED)
        tx_data = submit_resp.data['transaction']
        self.assertTrue(tx_data['transaction_id'].startswith('ELV-TXN-'))
        self.assertEqual(tx_data['payment_method'], 'bank_transfer')
        self.assertEqual(tx_data['amount'], '320000.00')
        self.assertEqual(tx_data['winning_bid_record'], self.winning_bid.id)
        self.assertTrue(tx_data['is_simulated_confirmation'])
        self.assertEqual(tx_data['status'], 'pending_verification')

        self.sold_lot.refresh_from_db()
        self.assertEqual(self.sold_lot.payment_status, 'under_verification')

        # Duplicate API submission while pending_verification must be blocked
        dup_resp = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.sold_lot.id, 'payment_method': 'cash', 'payer_reference': 'DUP-TRY'},
            format='json',
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(PaymentTransaction.objects.filter(lot=self.sold_lot).count(), 1)

        # Verify database-level partial unique constraint also rejects duplicate active records
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PaymentTransaction.objects.create(
                    transaction_id='ELV-TXN-MANUAL-DUP1',
                    lot=self.sold_lot,
                    winning_bid_record=self.winning_bid,
                    amount=Decimal('320000.00'),
                    payment_method='cash',
                    payer_reference='Manual bypass attempt',
                    status='pending_verification',
                )

    def test_complete_buyer_farmer_admin_workflow_reject_resubmit_and_approve(self):
        # 1. Buyer submits Cash confirmation
        self.client.force_authenticate(user=self.buyer)
        resp1 = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.sold_lot.id, 'payment_method': 'cash', 'payer_reference': 'Cash-Desk-01'},
            format='json',
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)
        tx1_id = resp1.data['transaction']['id']
        tx1_code = resp1.data['transaction']['transaction_id']

        # 2. Receipt detail authorization: buyer, farmer, admin allowed; unrelated users forbidden
        self.assertEqual(self.client.get(f'/api/payments/transactions/{tx1_id}/').status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.other_buyer)
        self.assertEqual(self.client.get(f'/api/payments/transactions/{tx1_id}/').status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.other_farmer)
        self.assertEqual(self.client.get(f'/api/payments/transactions/{tx1_id}/').status_code, status.HTTP_403_FORBIDDEN)

        # 3. Farmer checks Payment History (pending amount reflects ₹320,000.00)
        self.client.force_authenticate(user=self.farmer)
        self.assertEqual(self.client.get(f'/api/payments/transactions/{tx1_id}/').status_code, status.HTTP_200_OK)
        farmer_resp = self.client.get('/api/payments/farmer/')
        self.assertEqual(farmer_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(farmer_resp.data['summary']['sold_lots_count'], 1)
        self.assertEqual(farmer_resp.data['summary']['pending_count'], 1)
        self.assertEqual(farmer_resp.data['summary']['completed_count'], 0)
        self.assertEqual(farmer_resp.data['summary']['pending_amount'], '320000.00')
        self.assertEqual(farmer_resp.data['summary']['completed_amount'], '0.00')
        self.assertEqual(farmer_resp.data['sold_lots'][0]['winner_username'], 'buyer_winner')

        # 4. Non-admin cannot verify
        self.assertEqual(
            self.client.post(f'/api/payments/admin/transactions/{tx1_id}/verify/', {'action': 'approve'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 5. Admin inspects dashboard & rejects tx1 with remarks
        self.client.force_authenticate(user=self.admin)
        admin_list = self.client.get('/api/payments/admin/transactions/')
        self.assertEqual(admin_list.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_list.data['summary']['pending_verification_count'], 1)
        self.assertEqual(admin_list.data['summary']['awaiting_buyer_count'], 1)
        self.assertEqual(admin_list.data['summary']['total_pending_verification_amount'], '320000.00')
        self.assertEqual(admin_list.data['summary']['total_awaiting_buyer_amount'], '120000.00')
        self.assertEqual(admin_list.data['summary']['total_pending_amount'], '440000.00')

        reject_resp = self.client.post(
            f'/api/payments/admin/transactions/{tx1_id}/verify/',
            {'action': 'reject', 'remarks': 'Receipt reference unclear, please resubmit via UPI.'},
            format='json',
        )
        self.assertEqual(reject_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reject_resp.data['transaction']['status'], 'rejected')
        self.assertEqual(reject_resp.data['transaction']['lot_payment_status'], 'payment_rejected')
        self.sold_lot.refresh_from_db()
        self.assertEqual(self.sold_lot.payment_status, 'payment_rejected')

        # Cannot verify already rejected transaction again
        reverify_resp = self.client.post(
            f'/api/payments/admin/transactions/{tx1_id}/verify/',
            {'action': 'approve'},
            format='json',
        )
        self.assertEqual(reverify_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # 6. Buyer resubmits with UPI after rejection -> generates new unique transaction ID
        self.client.force_authenticate(user=self.buyer)
        resp2 = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.sold_lot.id, 'payment_method': 'upi', 'payer_reference': 'UPI-SIM-9902'},
            format='json',
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)
        tx2_id = resp2.data['transaction']['id']
        tx2_code = resp2.data['transaction']['transaction_id']
        self.assertNotEqual(tx1_code, tx2_code)

        # 7. Admin approves tx2
        self.client.force_authenticate(user=self.admin)
        approve_resp = self.client.post(
            f'/api/payments/admin/transactions/{tx2_id}/verify/',
            {'action': 'approve', 'remarks': 'Verified against simulated UPI batch.'},
            format='json',
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_resp.data['transaction']['status'], 'approved')
        self.assertEqual(approve_resp.data['transaction']['lot_payment_status'], 'paid')
        self.assertEqual(approve_resp.data['transaction']['verified_by_username'], 'admin_user')

        self.sold_lot.refresh_from_db()
        self.assertEqual(self.sold_lot.payment_status, 'paid')

        # Buyer cannot submit duplicate payment after approval
        self.client.force_authenticate(user=self.buyer)
        post_paid_dup = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.sold_lot.id, 'payment_method': 'upi', 'payer_reference': 'EXTRA'},
            format='json',
        )
        self.assertEqual(post_paid_dup.status_code, status.HTTP_400_BAD_REQUEST)

        # 8. Farmer sees completed payment totals updated cleanly
        self.client.force_authenticate(user=self.farmer)
        farmer_after = self.client.get('/api/payments/farmer/')
        self.assertEqual(farmer_after.status_code, status.HTTP_200_OK)
        self.assertEqual(farmer_after.data['summary']['completed_count'], 1)
        self.assertEqual(farmer_after.data['summary']['pending_count'], 0)
        self.assertEqual(farmer_after.data['summary']['completed_amount'], '320000.00')
        self.assertEqual(farmer_after.data['summary']['pending_amount'], '0.00')

        # 9. Admin filter & search tests (with second lot paid via other buyer too)
        self.client.force_authenticate(user=self.other_buyer)
        other_submit = self.client.post(
            '/api/payments/submit/',
            {'lot_id': self.other_sold_lot.id, 'payment_method': 'bank_transfer', 'payer_reference': 'RTGS-771'},
            format='json',
        )
        self.assertEqual(other_submit.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.admin)
        today_str = timezone.localdate().isoformat()
        filtered_method = self.client.get('/api/payments/admin/transactions/?payment_method=upi&status=approved')
        self.assertEqual(filtered_method.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_method.data['transactions']), 1)
        self.assertEqual(filtered_method.data['transactions'][0]['transaction_id'], tx2_code)

        filtered_buyer = self.client.get(
            f'/api/payments/admin/transactions/?buyer=buyer_other&farmer=farmer_two&start_date={today_str}&end_date={today_str}'
        )
        self.assertEqual(filtered_buyer.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_buyer.data['transactions']), 1)
        self.assertEqual(filtered_buyer.data['transactions'][0]['lot_name'], 'Vandanmedu Reserve')

        filtered_search = self.client.get(f'/api/payments/admin/transactions/?search={tx1_code}')
        self.assertEqual(filtered_search.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_search.data['transactions']), 1)
        self.assertEqual(filtered_search.data['transactions'][0]['status'], 'rejected')

        # Summary totals across all transactions
        summary = filtered_search.data['summary']
        self.assertEqual(summary['total_transactions_count'], 3)
        self.assertEqual(summary['completed_count'], 1)
        self.assertEqual(summary['pending_verification_count'], 1)
        self.assertEqual(summary['rejected_count'], 1)
        self.assertEqual(summary['total_completed_amount'], '320000.00')
        self.assertEqual(summary['total_pending_verification_amount'], '120000.00')
        self.assertEqual(summary['total_pending_amount'], '120000.00')
        self.assertEqual(summary['total_rejected_amount'], '320000.00')
