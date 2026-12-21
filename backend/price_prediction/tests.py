import tempfile
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.models import User
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Profile
from .models import HistoricalAuctionPrice


class PricePredictionModuleTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username='admin_price',
            email='adminprice@example.com',
            password='password123',
        )
        self.farmer = User.objects.create_user(
            username='farmer_price',
            email='farmerprice@example.com',
            password='password123',
        )
        Profile.objects.create(user=self.farmer, phone='9876543210', role='farmer')

        self.buyer = User.objects.create_user(
            username='buyer_price',
            email='buyerprice@example.com',
            password='password123',
        )
        Profile.objects.create(user=self.buyer, phone='9876543211', role='buyer')

    def test_auth_and_role_permissions(self):
        self.assertEqual(
            self.client.get('/api/price-prediction/overview/').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post('/api/price-prediction/predict/', {}).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get('/api/price-prediction/admin/records/').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Farmer & buyer cannot access admin CRUD or training endpoints
        for user in (self.farmer, self.buyer):
            self.client.force_authenticate(user=user)
            self.assertEqual(
                self.client.get('/api/price-prediction/admin/records/').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post('/api/price-prediction/admin/records/', {}).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post('/api/price-prediction/admin/train/').status_code,
                status.HTTP_403_FORBIDDEN,
            )

    def test_insufficient_data_blocks_fake_predictions_and_training(self):
        with tempfile.TemporaryDirectory() as tmp_dir, patch(
            'price_prediction.ml_engine.DEFAULT_MODELS_DIR', Path(tmp_dir)
        ):
            self.client.force_authenticate(user=self.farmer)
            ov = self.client.get('/api/price-prediction/overview/')
            self.assertEqual(ov.status_code, status.HTTP_200_OK)
            self.assertFalse(ov.data['model_trained'])
            self.assertIsNone(ov.data['grade_predicted_benchmarks'])
            self.assertEqual(ov.data['dataset_status']['total_records'], 0)
            self.assertFalse(ov.data['dataset_status']['ready'])

            # Predict endpoint must return 503 instead of fake prices
            pred = self.client.post(
                '/api/price-prediction/predict/',
                {
                    'grade': 'Premium',
                    'quantity_kg': '120',
                    'location': 'Kumily, Idukki',
                },
                format='json',
            )
            self.assertEqual(pred.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            self.assertFalse(pred.data['model_trained'])

            # Admin training must refuse with 400 when < 15 records exist
            self.client.force_authenticate(user=self.admin)
            train_res = self.client.post('/api/price-prediction/admin/train/')
            self.assertEqual(train_res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('15', train_res.data['error'])

    def test_admin_record_validation_crud_and_filters(self):
        self.client.force_authenticate(user=self.admin)

        past_date = (date.today() - timedelta(days=5)).isoformat()
        future_date = (date.today() + timedelta(days=2)).isoformat()

        # Future auction date, invalid grade, negative price/qty, invalid moisture rejected
        bad_payloads = [
            {
                'auction_date': future_date,
                'grade': 'Premium',
                'location': 'Kumily',
                'quantity_kg': '100',
                'actual_price_per_kg': '2600',
            },
            {
                'auction_date': past_date,
                'grade': 'InvalidGrade',
                'location': 'Kumily',
                'quantity_kg': '100',
                'actual_price_per_kg': '2600',
            },
            {
                'auction_date': past_date,
                'grade': 'Premium',
                'location': '   ',
                'quantity_kg': '100',
                'actual_price_per_kg': '2600',
            },
            {
                'auction_date': past_date,
                'grade': 'Premium',
                'location': 'Kumily',
                'quantity_kg': '-10',
                'actual_price_per_kg': '2600',
            },
            {
                'auction_date': past_date,
                'grade': 'Premium',
                'location': 'Kumily',
                'quantity_kg': '100',
                'actual_price_per_kg': '2600',
                'moisture_pct': '120',
            },
        ]
        for bp in bad_payloads:
            self.assertEqual(
                self.client.post('/api/price-prediction/admin/records/', bp, format='json').status_code,
                status.HTTP_400_BAD_REQUEST,
            )

        # Valid create (including blank optional moisture)
        r1 = self.client.post(
            '/api/price-prediction/admin/records/',
            {
                'auction_date': past_date,
                'grade': 'Premium',
                'location': 'Kumily, Idukki',
                'quantity_kg': '150.00',
                'actual_price_per_kg': '2750.00',
                'moisture_pct': '',
                'lot_reference': 'SB-101',
            },
            format='json',
        )
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(r1.data['moisture_pct'])
        rec_id = r1.data['id']

        r2 = self.client.post(
            '/api/price-prediction/admin/records/',
            {
                'auction_date': (date.today() - timedelta(days=20)).isoformat(),
                'grade': 'Defects',
                'location': 'Vandanmedu, Idukki',
                'quantity_kg': '80.00',
                'actual_price_per_kg': '1450.00',
                'moisture_pct': '13.20',
            },
            format='json',
        )
        self.assertEqual(r2.status_code, status.HTTP_201_CREATED)

        # Filter by grade and location
        prem_only = self.client.get('/api/price-prediction/admin/records/?grade=Premium')
        self.assertEqual(len(prem_only.data), 1)
        vandan_only = self.client.get('/api/price-prediction/admin/records/?location=Vandanmedu')
        self.assertEqual(len(vandan_only.data), 1)

        # Edit and delete record
        patch_res = self.client.patch(
            f'/api/price-prediction/admin/records/{rec_id}/',
            {'actual_price_per_kg': '2820.00', 'moisture_pct': '10.40'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['record']['actual_price_per_kg'], '2820.00')

        del_res = self.client.delete(f'/api/price-prediction/admin/records/{rec_id}/')
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertFalse(HistoricalAuctionPrice.objects.filter(pk=rec_id).exists())

    def test_ml_training_evaluation_farmer_prediction_and_buyer_benchmarks(self):
        with tempfile.TemporaryDirectory() as tmp_dir, patch(
            'price_prediction.ml_engine.DEFAULT_MODELS_DIR', Path(tmp_dir)
        ):
            grade_base = {
                'Premium': 2900,
                'Standard': 2450,
                'Substandard': 2000,
                'Defects': 1400,
            }
            locations = ['Kumily, Idukki', 'Vandanmedu, Idukki']
            for i in range(24):
                grade = ['Premium', 'Standard', 'Substandard', 'Defects'][i % 4]
                loc = locations[i % 2]
                loc_adj = 120 if loc.startswith('Kumily') else -40
                moist = Decimal(str(9.5 + (i % 5) * 0.8)) if i % 4 != 3 else None
                moist_adj = float(11 - moist) * 25 if moist is not None else 0
                price = Decimal(str(round(grade_base[grade] + loc_adj + moist_adj + (i % 3) * 35, 2)))
                HistoricalAuctionPrice.objects.create(
                    auction_date=date.today() - timedelta(days=90 - i * 3),
                    grade=grade,
                    location=loc,
                    quantity_kg=Decimal(str(80 + (i % 6) * 25)),
                    actual_price_per_kg=price,
                    moisture_pct=moist,
                    lot_reference=f'HIST-{i + 1}',
                    created_by=self.admin,
                )

            # Admin triggers real training & evaluation
            self.client.force_authenticate(user=self.admin)
            train_res = self.client.post('/api/price-prediction/admin/train/')
            self.assertEqual(train_res.status_code, status.HTTP_200_OK)
            self.assertTrue(train_res.data['model_trained'])
            meta = train_res.data['model_info']
            self.assertIn(meta['algorithm'], {'RandomForestRegressor', 'ExtraTreesRegressor', 'Ridge'})
            self.assertEqual(meta['total_records'], 24)
            self.assertIn('mae', meta['metrics'])
            self.assertIn('rmse', meta['metrics'])
            self.assertIn('r2', meta['metrics'])
            self.assertGreater(len(meta['actual_vs_predicted']), 0)
            self.assertTrue((Path(tmp_dir) / 'price_model.joblib').is_file())
            self.assertTrue((Path(tmp_dir) / 'price_model_metadata.json').is_file())

            # Farmer prediction validation
            self.client.force_authenticate(user=self.farmer)
            self.assertEqual(
                self.client.post(
                    '/api/price-prediction/predict/',
                    {'grade': 'Premium', 'quantity_kg': '0', 'location': 'Kumily, Idukki'},
                    format='json',
                ).status_code,
                status.HTTP_400_BAD_REQUEST,
            )

            # Farmer prediction WITH moisture & known location
            pred_known = self.client.post(
                '/api/price-prediction/predict/',
                {
                    'grade': 'Premium',
                    'quantity_kg': '125',
                    'location': 'Kumily, Idukki',
                    'moisture_pct': '10.2',
                },
                format='json',
            )
            self.assertEqual(pred_known.status_code, status.HTTP_200_OK)
            self.assertGreater(pred_known.data['predicted_price_per_kg'], 0)
            self.assertAlmostEqual(
                pred_known.data['estimated_total_value'],
                round(pred_known.data['predicted_price_per_kg'] * 125.0, 2),
                places=1,
            )
            self.assertTrue(pred_known.data['confidence']['location_seen_in_training'])
            self.assertTrue(pred_known.data['confidence']['moisture_provided'])
            self.assertTrue(pred_known.data['explanation']['summary'])
            self.assertGreater(len(pred_known.data['explanation']['factors']), 0)

            # Farmer prediction WITHOUT moisture & unseen location -> imputed + caveats + lower confidence
            pred_unseen = self.client.post(
                '/api/price-prediction/predict/',
                {
                    'grade': 'Standard',
                    'quantity_kg': '100',
                    'location': 'Bodinayakanur, Tamil Nadu',
                    'moisture_pct': '',
                },
                format='json',
            )
            self.assertEqual(pred_unseen.status_code, status.HTTP_200_OK)
            self.assertIsNone(pred_unseen.data['moisture_pct'])
            self.assertIsNotNone(pred_unseen.data['imputed_moisture_pct'])
            self.assertFalse(pred_unseen.data['confidence']['location_seen_in_training'])
            self.assertFalse(pred_unseen.data['confidence']['moisture_provided'])
            self.assertLess(
                pred_unseen.data['confidence']['score'],
                pred_known.data['confidence']['score'],
            )
            self.assertGreater(len(pred_unseen.data['explanation']['caveats']), 0)

            # Buyer views market predictions across all 4 grades & trend charts
            self.client.force_authenticate(user=self.buyer)
            buyer_ov = self.client.get(
                '/api/price-prediction/overview/?benchmark_location=Kumily,+Idukki&benchmark_quantity=150'
            )
            self.assertEqual(buyer_ov.status_code, status.HTTP_200_OK)
            self.assertTrue(buyer_ov.data['model_trained'])
            self.assertEqual(
                set(buyer_ov.data['grade_predicted_benchmarks'].keys()),
                {'Premium', 'Standard', 'Substandard', 'Defects'},
            )
            self.assertGreater(
                buyer_ov.data['grade_predicted_benchmarks']['Premium']['predicted_price_per_kg'],
                buyer_ov.data['grade_predicted_benchmarks']['Defects']['predicted_price_per_kg'],
            )
            self.assertEqual(len(buyer_ov.data['grade_summary']), 4)
            self.assertGreater(len(buyer_ov.data['location_summary']), 0)
            self.assertGreater(len(buyer_ov.data['trend_series']), 0)
