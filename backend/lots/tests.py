import io
import tempfile
import zipfile
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageEnhance

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Profile
from ml.download_cardamom_dataset import (
    analyze_image_dataset,
    parse_hf_cardamom_filename,
    remove_exact_duplicates,
)
from ml.import_roboflow_dataset import convert_roboflow_export
from ml.prepare_datasets import normalize_grade_label
from ml.train_grading_cnn import train_grading_model
from ml.train_price_model import train_price_model
from .models import Lot, Bid


class LotsAuctionAndAITests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username="admin_lot",
            email="admin@example.com",
            password="password123",
        )
        self.farmer = User.objects.create_user(
            username="farmer_one",
            email="farmer1@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.farmer, phone="9999999991", role="farmer")

        self.other_farmer = User.objects.create_user(
            username="farmer_two",
            email="farmer2@example.com",
            password="password123",
        )
        Profile.objects.create(
            user=self.other_farmer, phone="9999999992", role="farmer"
        )

        self.buyer = User.objects.create_user(
            username="buyer_one",
            email="buyer1@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.buyer, phone="9999999993", role="buyer")

        self.buyer_two = User.objects.create_user(
            username="buyer_two",
            email="buyer2@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.buyer_two, phone="9999999994", role="buyer")

        self.pending_lot = Lot.objects.create(
            farmer=self.farmer,
            lot_name="Pending Idukki Lot",
            quantity=Decimal("100.00"),
            price_per_kg=Decimal("2200.00"),
            harvest_date=date(2026, 11, 1),
            moisture=Decimal("11.50"),
            location="Kumily, Idukki",
            grade="AGEB (Alleppey Green Extra Bold)",
            status="pending",
        )
        self.approved_lot = Lot.objects.create(
            farmer=self.farmer,
            lot_name="Approved Green Lot",
            quantity=Decimal("150.00"),
            price_per_kg=Decimal("2500.00"),
            harvest_date=date(2026, 11, 5),
            moisture=Decimal("10.80"),
            location="Vandanmedu, Idukki",
            grade="AGB (Alleppey Green Bold)",
            status="approved",
        )

    def test_farmer_can_edit_and_delete_pending_lot_only(self):
        self.client.force_authenticate(user=self.farmer)

        patch_ok = self.client.patch(
            f"/api/lots/{self.pending_lot.id}/",
            {"lot_name": "Updated Pending Lot", "location": "Kattappana"},
            format="json",
        )
        self.assertEqual(patch_ok.status_code, status.HTTP_200_OK)
        self.pending_lot.refresh_from_db()
        self.assertEqual(self.pending_lot.lot_name, "Updated Pending Lot")
        self.assertEqual(self.pending_lot.location, "Kattappana")

        # Cannot edit approved lot
        patch_fail = self.client.patch(
            f"/api/lots/{self.approved_lot.id}/",
            {"lot_name": "Should Fail"},
            format="json",
        )
        self.assertEqual(patch_fail.status_code, status.HTTP_400_BAD_REQUEST)

        # Cannot delete approved lot
        del_fail = self.client.delete(f"/api/lots/{self.approved_lot.id}/")
        self.assertEqual(del_fail.status_code, status.HTTP_400_BAD_REQUEST)

        # Can delete pending lot
        del_ok = self.client.delete(f"/api/lots/{self.pending_lot.id}/")
        self.assertEqual(del_ok.status_code, status.HTTP_200_OK)
        self.assertFalse(Lot.objects.filter(pk=self.pending_lot.id).exists())

    def test_bidding_rules_and_history(self):
        # Owner farmer cannot bid on own lot
        self.client.force_authenticate(user=self.farmer)
        own_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2600.00"},
            format="json",
        )
        self.assertEqual(own_bid.status_code, status.HTTP_403_FORBIDDEN)

        # Another farmer cannot bid either
        self.client.force_authenticate(user=self.other_farmer)
        farmer_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2600.00"},
            format="json",
        )
        self.assertEqual(farmer_bid.status_code, status.HTTP_403_FORBIDDEN)

        # Buyer cannot bid below expected price
        self.client.force_authenticate(user=self.buyer)
        low_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2000.00"},
            format="json",
        )
        self.assertEqual(low_bid.status_code, status.HTTP_400_BAD_REQUEST)

        # Buyer cannot bid on pending lot
        pending_bid = self.client.post(
            f"/api/lots/{self.pending_lot.id}/bid/",
            {"amount": "2500.00"},
            format="json",
        )
        self.assertEqual(pending_bid.status_code, status.HTTP_400_BAD_REQUEST)

        # Buyer places valid opening bid
        first_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2550.00"},
            format="json",
        )
        self.assertEqual(first_bid.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first_bid.data["highest_bid"], "2550.00")

        # Next bid must exceed current highest bid
        equal_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2550.00"},
            format="json",
        )
        self.assertEqual(equal_bid.status_code, status.HTTP_400_BAD_REQUEST)

        higher_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2700.00"},
            format="json",
        )
        self.assertEqual(higher_bid.status_code, status.HTTP_201_CREATED)
        self.assertEqual(higher_bid.data["bid_count"], 2)

        # Farmer can view bids received on their lot
        self.client.force_authenticate(user=self.farmer)
        lot_bids = self.client.get(f"/api/lots/{self.approved_lot.id}/bids/")
        self.assertEqual(lot_bids.status_code, status.HTTP_200_OK)
        self.assertEqual(lot_bids.data["highest_bid"], "2700.00")
        self.assertEqual(len(lot_bids.data["bids"]), 2)

    def test_ai_untrained_states_and_validation(self):
        with tempfile.TemporaryDirectory() as empty_models_dir:
            empty_path = Path(empty_models_dir)
            with patch("ml.inference.MODELS_DIR", empty_path):
                self.client.force_authenticate(user=self.farmer)

                # GET grading status when untrained
                grade_status = self.client.get("/api/lots/ai/grade/")
                self.assertEqual(grade_status.status_code, status.HTTP_200_OK)
                self.assertFalse(grade_status.data["model_trained"])
                self.assertEqual(grade_status.data["status"], "untrained")
                self.assertEqual(
                    grade_status.data["supported_classes"],
                    ["Premium", "Standard", "Substandard", "Defects"],
                )
                self.assertEqual(
                    set(grade_status.data["dataset_status"]["class_counts"].keys()),
                    {"Premium", "Standard", "Substandard", "Defects"},
                )

                # Invalid/corrupt image returns 400
                bad_file = SimpleUploadedFile(
                    "not_an_image.txt", b"invalid bytes", content_type="text/plain"
                )
                bad_img_res = self.client.post(
                    "/api/lots/ai/grade/", {"image": bad_file}, format="multipart"
                )
                self.assertEqual(bad_img_res.status_code, status.HTTP_400_BAD_REQUEST)

                # Valid image with no trained CNN returns 503 (never fake predictions)
                buf = io.BytesIO()
                Image.new("RGB", (64, 64), color=(45, 150, 60)).save(buf, format="PNG")
                buf.seek(0)
                valid_img = SimpleUploadedFile(
                    "cardamom.png", buf.read(), content_type="image/png"
                )
                untrained_grade_res = self.client.post(
                    "/api/lots/ai/grade/", {"image": valid_img}, format="multipart"
                )
                self.assertEqual(
                    untrained_grade_res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE
                )
                self.assertFalse(untrained_grade_res.data["model_trained"])

                # GET price prediction status when untrained & insufficient data (2 lots < 15)
                price_status = self.client.get("/api/lots/ai/predict-price/")
                self.assertEqual(price_status.status_code, status.HTTP_200_OK)
                self.assertFalse(price_status.data["model_trained"])
                self.assertFalse(price_status.data["dataset_status"]["ready"])

                # Invalid moisture returns 400
                bad_price_input = self.client.post(
                    "/api/lots/ai/predict-price/",
                    {"moisture": "150", "quantity": "100"},
                    format="json",
                )
                self.assertEqual(bad_price_input.status_code, status.HTTP_400_BAD_REQUEST)

                # Valid input with untrained model returns 503 (never fake predictions)
                untrained_price_res = self.client.post(
                    "/api/lots/ai/predict-price/",
                    {"moisture": "11.0", "quantity": "100"},
                    format="json",
                )
                self.assertEqual(
                    untrained_price_res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE
                )
                self.assertFalse(untrained_price_res.data["model_trained"])

                # Training price model on insufficient data (< 15 records) is blocked
                with self.assertRaises(ValueError):
                    train_price_model(models_dir=empty_path, min_records=15)

                # Non-admin cannot call train-price; admin receives 400 on insufficient data
                forbidden_train = self.client.post("/api/lots/ai/train-price/")
                self.assertEqual(forbidden_train.status_code, status.HTTP_403_FORBIDDEN)

                self.client.force_authenticate(user=self.admin)
                insufficient_train = self.client.post("/api/lots/ai/train-price/")
                self.assertEqual(
                    insufficient_train.status_code, status.HTTP_400_BAD_REQUEST
                )

    def test_ml_training_and_api_inference_end_to_end(self):
        # Verify 4-class grade normalization (Substandard must not match Standard)
        self.assertEqual(normalize_grade_label("Premium"), "Premium")
        self.assertEqual(normalize_grade_label("Standard"), "Standard")
        self.assertEqual(normalize_grade_label("Substandard"), "Substandard")
        self.assertEqual(normalize_grade_label("Defects"), "Defects")
        self.assertEqual(normalize_grade_label("AGEB (Extra Bold)"), "Premium")

        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            ds_dir = tmp_path / "images"
            models_dir = tmp_path / "models"

            # Create isolated sample images for Premium, Standard, Substandard, Defects
            class_colors = {
                "Premium": (35, 165, 55),
                "Standard": (95, 145, 70),
                "Substandard": (145, 130, 75),
                "Defects": (110, 70, 50),
            }
            for cls_folder, rgb in class_colors.items():
                cls_path = ds_dir / cls_folder
                cls_path.mkdir(parents=True, exist_ok=True)
                for idx in range(5):
                    img_path = cls_path / f"sample_{idx}.png"
                    im = Image.new("RGB", (64, 64), color=(225, 225, 225))
                    ImageDraw.Draw(im).ellipse((18, 22, 46, 42), fill=rgb)
                    im.save(img_path, format="PNG")

            # Train real 4-class PyTorch MobileNetV2 classifier in temp directory
            cnn_out = train_grading_model(
                dataset_dir=ds_dir,
                models_dir=models_dir,
                epochs=2,
                batch_size=4,
                min_per_class=5,
                use_pretrained=False,
            )
            cnn_meta = cnn_out["metadata"]
            self.assertIn("val_accuracy", cnn_meta)
            self.assertEqual(
                cnn_meta["classes"],
                ["Premium", "Standard", "Substandard", "Defects"],
            )
            self.assertEqual(len(cnn_meta["confusion_matrix"]), 4)
            self.assertEqual(len(cnn_meta["confusion_matrix"][0]), 4)
            self.assertEqual(
                set(cnn_meta["per_class_metrics"].keys()),
                {"Premium", "Standard", "Substandard", "Defects"},
            )

            # Populate 15 historical lots in test DB to train Random Forest Regressor
            for i in range(15):
                grade = ["Premium", "Standard", "Substandard", "Defects"][i % 4]
                moisture = Decimal(str(9.5 + (i % 6)))
                base_price = Decimal(str(2900 - (i % 4) * 350 - (i % 5) * 40))
                Lot.objects.create(
                    farmer=self.farmer,
                    lot_name=f"Hist Lot {i}",
                    quantity=Decimal(str(80 + i * 10)),
                    price_per_kg=base_price,
                    harvest_date=date(2026, (i % 12) + 1, 10),
                    moisture=moisture,
                    location="Kumily, Idukki" if i % 2 == 0 else "Munnar, Idukki",
                    grade=grade,
                    status="sold" if i % 2 == 0 else "approved",
                    winning_bid=base_price + Decimal("150.00") if i % 2 == 0 else None,
                )

            rf_out = train_price_model(models_dir=models_dir, min_records=15)
            self.assertIn("mae", rf_out["metadata"]["metrics"])
            self.assertIn("rmse", rf_out["metadata"]["metrics"])
            self.assertGreater(len(rf_out["metadata"]["actual_vs_predicted"]), 0)

            # Verify Django API endpoints load trained artifacts from models_dir
            with patch("ml.inference.MODELS_DIR", models_dir), patch(
                "ml.inference.IMAGE_DATASET_DIR", ds_dir
            ):
                self.client.force_authenticate(user=self.farmer)

                # CNN Grade inference across 4 classes
                buf = io.BytesIO()
                test_im = Image.new("RGB", (64, 64), color=(225, 225, 225))
                ImageDraw.Draw(test_im).ellipse((18, 22, 46, 42), fill=(35, 165, 55))
                test_im.save(buf, format="PNG")
                buf.seek(0)
                upload = SimpleUploadedFile(
                    "test_pod.png", buf.read(), content_type="image/png"
                )
                grade_res = self.client.post(
                    "/api/lots/ai/grade/", {"image": upload}, format="multipart"
                )
                self.assertEqual(grade_res.status_code, status.HTTP_200_OK)
                self.assertTrue(grade_res.data["model_trained"])
                self.assertIn(
                    grade_res.data["predicted_grade"],
                    ["Premium", "Standard", "Substandard", "Defects"],
                )
                self.assertGreater(grade_res.data["confidence"], 0)
                self.assertEqual(len(grade_res.data["class_probabilities"]), 4)
                self.assertIn("per_class_metrics", grade_res.data["model_info"])
                self.assertIn("confusion_matrix", grade_res.data["model_info"])

                # Random Forest Price inference
                price_res = self.client.post(
                    "/api/lots/ai/predict-price/",
                    {
                        "moisture": "10.5",
                        "quantity": "120",
                        "grade": "Premium",
                        "location": "Kumily, Idukki",
                        "expected_price_per_kg": "2600",
                        "harvest_month": "11",
                    },
                    format="json",
                )
                self.assertEqual(price_res.status_code, status.HTTP_200_OK)
                self.assertTrue(price_res.data["model_trained"])
                self.assertIsNotNone(price_res.data["predicted_price_per_kg"])
                self.assertIn("mae", price_res.data["model_info"]["metrics"])

    def test_multi_buyer_bidding_and_leading_outbid_status(self):
        # Buyer 1 places opening bid
        self.client.force_authenticate(user=self.buyer)
        b1_first = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2550.00"},
            format="json",
        )
        self.assertEqual(b1_first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b1_first.data["user_bid_status"], "leading")

        # Buyer 2 outbids Buyer 1
        self.client.force_authenticate(user=self.buyer_two)
        b2_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2800.00"},
            format="json",
        )
        self.assertEqual(b2_bid.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b2_bid.data["highest_bidder"], "buyer_two")

        # Buyer 1 sees outbid status in browse, my-bids, and lot bids
        self.client.force_authenticate(user=self.buyer)
        browse_b1 = self.client.get("/api/lots/browse/")
        self.assertEqual(browse_b1.status_code, status.HTTP_200_OK)
        self.assertEqual(browse_b1.data[0]["user_bid_status"], "outbid")

        my_bids_b1 = self.client.get("/api/lots/my-bids/")
        self.assertEqual(my_bids_b1.status_code, status.HTTP_200_OK)
        self.assertEqual(len(my_bids_b1.data), 1)
        self.assertEqual(my_bids_b1.data[0]["bid_status"], "outbid")
        self.assertFalse(my_bids_b1.data[0]["user_is_leading"])

        # Buyer 1 bids again to reclaim lead
        b1_reclaim = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2950.00"},
            format="json",
        )
        self.assertEqual(b1_reclaim.status_code, status.HTTP_201_CREATED)

        my_bids_b1_after = self.client.get("/api/lots/my-bids/")
        statuses = [row["bid_status"] for row in my_bids_b1_after.data]
        self.assertEqual(statuses, ["leading", "superseded"])
        self.assertTrue(all(row["user_is_leading"] for row in my_bids_b1_after.data))

        # Buyer 2 now sees outbid
        self.client.force_authenticate(user=self.buyer_two)
        my_bids_b2 = self.client.get("/api/lots/my-bids/")
        self.assertEqual(my_bids_b2.data[0]["bid_status"], "outbid")
        self.assertFalse(my_bids_b2.data[0]["user_is_leading"])

        # Recent auction activity reflects all 3 bids newest first
        activity = self.client.get("/api/lots/auction-activity/")
        self.assertEqual(activity.status_code, status.HTTP_200_OK)
        self.assertEqual(len(activity.data), 3)
        self.assertEqual(activity.data[0]["amount"], "2950.00")
        self.assertTrue(activity.data[0]["is_highest_bid"])

    def test_browse_filters_sorting_and_jwt_auth(self):
        # Unauthenticated request is rejected
        unauth = self.client.get("/api/lots/browse/")
        self.assertEqual(unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        # Create second approved lot with lower price
        Lot.objects.create(
            farmer=self.other_farmer,
            lot_name="Budget Munnar Cardamom",
            quantity=Decimal("80.00"),
            price_per_kg=Decimal("1800.00"),
            harvest_date=date(2026, 11, 10),
            moisture=Decimal("12.00"),
            location="Munnar, Idukki",
            grade="AGS (Alleppey Green Superior)",
            status="approved",
        )

        # Obtain JWT token pair via login endpoint and refresh
        login_res = self.client.post(
            "/api/accounts/login/",
            {"username": "buyer_one", "password": "password123"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        access = login_res.data["access"]
        refresh = login_res.data["refresh"]

        refresh_res = self.client.post(
            "/api/accounts/token/refresh/",
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        new_access = refresh_res.data["access"]

        auth_header = {"HTTP_AUTHORIZATION": f"Bearer {new_access}"}

        # Browse only shows approved lots (2 approved, 1 pending excluded)
        all_browse = self.client.get("/api/lots/browse/", **auth_header)
        self.assertEqual(all_browse.status_code, status.HTTP_200_OK)
        self.assertEqual(len(all_browse.data), 2)

        # Search by farmer username
        by_farmer = self.client.get(
            "/api/lots/browse/?search=farmer_two", **auth_header
        )
        self.assertEqual(len(by_farmer.data), 1)
        self.assertEqual(by_farmer.data[0]["lot_name"], "Budget Munnar Cardamom")

        # Filter by price range & sort by lowest price
        sorted_asc = self.client.get(
            "/api/lots/browse/?sort=price_asc", **auth_header
        )
        self.assertEqual(sorted_asc.data[0]["price_per_kg"], "1800.00")

        sorted_desc = self.client.get(
            "/api/lots/browse/?sort=price_desc", **auth_header
        )
        self.assertEqual(sorted_desc.data[0]["price_per_kg"], "2500.00")

    def test_auction_closing_winner_selection_and_late_bid_prevention(self):
        # Admin approves pending lot and verifies auction_end_time is set
        self.client.force_authenticate(user=self.admin)
        future_end = (timezone.now() + timedelta(hours=2)).isoformat()
        approve_res = self.client.post(
            f"/api/lots/admin/{self.pending_lot.id}/approve/",
            {"auction_end_time": future_end},
            format="json",
        )
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)
        self.pending_lot.refresh_from_db()
        self.assertEqual(self.pending_lot.status, "approved")
        self.assertIsNotNone(self.pending_lot.auction_end_time)

        # Buyer 1 and Buyer 2 bid on approved_lot
        self.client.force_authenticate(user=self.buyer)
        self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2600.00"},
            format="json",
        )
        self.client.force_authenticate(user=self.buyer_two)
        self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2900.00"},
            format="json",
        )

        # Simulate auction_end_time passing for approved_lot (with bids) and pending_lot (no bids)
        past = timezone.now() - timedelta(minutes=5)
        Lot.objects.filter(pk=self.approved_lot.id).update(auction_end_time=past)
        Lot.objects.filter(pk=self.pending_lot.id).update(auction_end_time=past)

        # Late bid on expired lot with bids must fail and auto-close lot as Sold
        self.client.force_authenticate(user=self.buyer)
        late_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "3100.00"},
            format="json",
        )
        self.assertEqual(late_bid.status_code, status.HTTP_400_BAD_REQUEST)
        self.approved_lot.refresh_from_db()
        self.assertEqual(self.approved_lot.status, "sold")
        self.assertEqual(self.approved_lot.winner_id, self.buyer_two.id)
        self.assertEqual(self.approved_lot.winning_bid, Decimal("2900.00"))
        self.assertEqual(self.approved_lot.payment_status, "pending_payment")

        # Subsequent bid on already sold lot is also rejected
        sold_bid = self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "3500.00"},
            format="json",
        )
        self.assertEqual(sold_bid.status_code, status.HTTP_400_BAD_REQUEST)

        # Late bid on expired lot with NO bids marks it unsold and rejects bid
        no_bid_late = self.client.post(
            f"/api/lots/{self.pending_lot.id}/bid/",
            {"amount": "2300.00"},
            format="json",
        )
        self.assertEqual(no_bid_late.status_code, status.HTTP_400_BAD_REQUEST)
        self.pending_lot.refresh_from_db()
        self.assertEqual(self.pending_lot.status, "unsold")
        self.assertIsNone(self.pending_lot.winner)
        self.assertEqual(self.pending_lot.payment_status, "not_applicable")

        # Expired/sold/unsold lots no longer appear in BrowseLotsView
        browse_after = self.client.get("/api/lots/browse/")
        self.assertEqual(len(browse_after.data), 0)

        # Buyer 2 sees won auction; Buyer 1 sees unsuccessful auction
        self.client.force_authenticate(user=self.buyer_two)
        b2_results = self.client.get("/api/lots/buyer-results/")
        self.assertEqual(b2_results.status_code, status.HTTP_200_OK)
        self.assertEqual(len(b2_results.data["won_auctions"]), 1)
        self.assertEqual(
            b2_results.data["won_auctions"][0]["payment_status_display"],
            "Pending Payment",
        )

        self.client.force_authenticate(user=self.buyer)
        b1_results = self.client.get("/api/lots/buyer-results/")
        self.assertEqual(len(b1_results.data["won_auctions"]), 0)
        self.assertEqual(len(b1_results.data["unsuccessful_auctions"]), 1)

        # Farmer sees winner details on my-lots
        self.client.force_authenticate(user=self.farmer)
        farmer_lots = self.client.get("/api/lots/my-lots/")
        sold_entry = [l for l in farmer_lots.data if l["id"] == self.approved_lot.id][0]
        self.assertEqual(sold_entry["winner_username"], "buyer_two")
        self.assertEqual(sold_entry["winning_bid"], "2900.00")
        self.assertEqual(sold_entry["payment_status_display"], "Pending Payment")

        # Non-admin cannot call admin close-auction; admin cannot modify sold lot
        close_forbidden = self.client.post(
            f"/api/lots/admin/{self.approved_lot.id}/close-auction/"
        )
        self.assertEqual(close_forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        modify_sold = self.client.post(
            f"/api/lots/admin/{self.approved_lot.id}/reject/"
        )
        self.assertEqual(modify_sold.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_can_close_active_auction_early(self):
        self.client.force_authenticate(user=self.buyer)
        self.client.post(
            f"/api/lots/{self.approved_lot.id}/bid/",
            {"amount": "2650.00"},
            format="json",
        )

        self.client.force_authenticate(user=self.admin)
        close_res = self.client.post(
            f"/api/lots/admin/{self.approved_lot.id}/close-auction/"
        )
        self.assertEqual(close_res.status_code, status.HTTP_200_OK)
        self.assertEqual(close_res.data["lot"]["status"], "sold")
        self.assertEqual(close_res.data["lot"]["winner_username"], "buyer_one")
        self.assertEqual(close_res.data["lot"]["winning_bid"], "2650.00")
        self.assertEqual(
            close_res.data["lot"]["payment_status_display"], "Pending Payment"
        )

    def test_roboflow_yolo_export_conversion(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir)
            export_dir = tmp_path / "rf_export"
            (export_dir / "train" / "images").mkdir(parents=True)
            (export_dir / "train" / "labels").mkdir(parents=True)
            dest_dir = tmp_path / "converted"

            (export_dir / "data.yaml").write_text(
                "names: ['Defective', 'Premium', 'Standard', 'Substandard']\nnc: 4\n",
                encoding="utf-8",
            )
            Image.new("RGB", (200, 200), color=(40, 140, 60)).save(
                export_dir / "train" / "images" / "sample1.jpg", format="JPEG"
            )
            (export_dir / "train" / "labels" / "sample1.txt").write_text(
                "0 0.25 0.25 0.30 0.30\n"
                "1 0.75 0.25 0.30 0.30\n"
                "2 0.25 0.75 0.30 0.30\n"
                "3 0.75 0.75 0.30 0.30\n",
                encoding="utf-8",
            )

            zip_path = tmp_path / "export.zip"
            with zipfile.ZipFile(zip_path, "w") as zf:
                for p in export_dir.rglob("*"):
                    if p.is_file():
                        zf.write(p, p.relative_to(export_dir))

            result = convert_roboflow_export(zip_path, dest_dir=dest_dir)
            self.assertEqual(result["format"], "yolo_object_detection_cropped")
            self.assertEqual(
                result["counts"],
                {"Premium": 1, "Standard": 1, "Substandard": 1, "Defects": 1},
            )

    def test_hf_filename_mapping_and_dataset_analysis(self):
        self.assertEqual(
            parse_hf_cardamom_filename("premium (1).jpg"),
            ("Premium", "cardamomqv_premium_001.jpg"),
        )
        self.assertEqual(
            parse_hf_cardamom_filename("standard (42).jpg"),
            ("Standard", "cardamomqv_standard_042.jpg"),
        )
        self.assertEqual(
            parse_hf_cardamom_filename("substandard (100).jpg"),
            ("Substandard", "cardamomqv_substandard_100.jpg"),
        )
        self.assertEqual(
            parse_hf_cardamom_filename("defect (7).jpg"),
            ("Defects", "cardamomqv_defects_007.jpg"),
        )
        self.assertIsNone(parse_hf_cardamom_filename("README.md"))
        self.assertIsNone(parse_hf_cardamom_filename("resized"))

        with tempfile.TemporaryDirectory() as tmp_dir:
            ds_dir = Path(tmp_dir)
            for cls_idx, cls_name in enumerate(("Premium", "Standard", "Substandard", "Defects")):
                cls_dir = ds_dir / cls_name
                cls_dir.mkdir(parents=True)
                for idx in range(2):
                    img = Image.new("RGB", (64, 64), color=(10 + cls_idx * 20, 100 + idx * 30, 40))
                    img.save(cls_dir / f"sample_{idx}.jpg", format="JPEG")

            # Add one cross-class duplicate and one within-class duplicate
            dup_cross = Image.new("RGB", (64, 64), color=(200, 50, 50))
            dup_cross.save(ds_dir / "Standard" / "dup_cross.jpg", format="JPEG")
            dup_cross.save(ds_dir / "Substandard" / "dup_cross.jpg", format="JPEG")

            dup_within = Image.new("RGB", (64, 64), color=(50, 50, 200))
            dup_within.save(ds_dir / "Premium" / "dup_a.jpg", format="JPEG")
            dup_within.save(ds_dir / "Premium" / "dup_b.jpg", format="JPEG")

            analysis = analyze_image_dataset(ds_dir, min_per_class=2)
            self.assertTrue(analysis["ready_for_training"])
            self.assertEqual(analysis["total_images"], 12)
            self.assertEqual(analysis["resolutions"], {"64x64": 12})
            self.assertEqual(analysis["color_modes"], {"RGB": 12})
            self.assertEqual(analysis["duplicate_groups_cross_class"], 1)
            self.assertEqual(analysis["duplicate_groups_within_class"], 1)

            dedup_res = remove_exact_duplicates(ds_dir)
            self.assertEqual(dedup_res["removed_cross_class_count"], 2)
            self.assertEqual(dedup_res["removed_within_class_count"], 1)

            clean_analysis = analyze_image_dataset(ds_dir, min_per_class=2)
            self.assertEqual(clean_analysis["total_images"], 9)
            self.assertEqual(clean_analysis["duplicate_groups_cross_class"], 0)
            self.assertEqual(clean_analysis["duplicate_groups_within_class"], 0)

    def test_trained_ai_grade_endpoint_integration(self):
        from ml.prepare_datasets import IMAGE_DATASET_DIR, MODELS_DIR

        model_path = MODELS_DIR / "cardamom_grade_cnn.pt"
        ood_path = MODELS_DIR / "cardamom_grade_ood.npz"
        if not model_path.is_file() or not ood_path.is_file():
            self.skipTest("Trained cardamom_grade_cnn.pt / cardamom_grade_ood.npz not present.")

        def _to_upload(im: Image.Image, name: str, fmt: str = "JPEG", exif=None) -> SimpleUploadedFile:
            b = io.BytesIO()
            save_kwargs = {"format": fmt}
            if exif is not None:
                save_kwargs["exif"] = exif
            im.save(b, **save_kwargs)
            b.seek(0)
            ctype = "image/png" if fmt == "PNG" else "image/jpeg"
            return SimpleUploadedFile(name, b.read(), content_type=ctype)

        # 1. Unauthenticated requests must return 401
        unauth_res = self.client.get("/api/lots/ai/grade/")
        self.assertEqual(unauth_res.status_code, status.HTTP_401_UNAUTHORIZED)

        dummy_ok = Image.new("RGB", (224, 224), color=(225, 225, 225))
        ImageDraw.Draw(dummy_ok).ellipse((70, 90, 150, 134), fill=(50, 145, 65))
        unauth_post = self.client.post(
            "/api/lots/ai/grade/",
            {"image": _to_upload(dummy_ok, "unauth.jpg")},
            format="multipart",
        )
        self.assertEqual(unauth_post.status_code, status.HTTP_401_UNAUTHORIZED)

        # 2. Authenticated status exposes OOD readiness and supported input scope
        self.client.force_authenticate(user=self.farmer)
        status_res = self.client.get("/api/lots/ai/grade/")
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        self.assertTrue(status_res.data["ood_detection_enabled"])
        self.assertIn("single green cardamom pod", status_res.data["supported_input_scope"].lower())

        # 3. Input validation: missing, non-image, corrupt, tiny, blank, transparent, extreme aspect ratio
        missing_res = self.client.post("/api/lots/ai/grade/", {}, format="multipart")
        self.assertEqual(missing_res.status_code, status.HTTP_400_BAD_REQUEST)

        for fname, payload, ctype in [
            ("bad.txt", b"not an image", "text/plain"),
            ("corrupt.jpg", b"\xff\xd8\xff\xe0corruptjpeg", "image/jpeg"),
        ]:
            res = self.client.post(
                "/api/lots/ai/grade/",
                {"image": SimpleUploadedFile(fname, payload, content_type=ctype)},
                format="multipart",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        tiny_img = Image.new("RGB", (32, 32), color=(220, 220, 220))
        ImageDraw.Draw(tiny_img).ellipse((8, 10, 24, 22), fill=(40, 140, 50))
        self.assertEqual(
            self.client.post(
                "/api/lots/ai/grade/",
                {"image": _to_upload(tiny_img, "tiny.jpg")},
                format="multipart",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        blank_img = Image.new("RGB", (224, 224), color=(240, 240, 240))
        self.assertEqual(
            self.client.post(
                "/api/lots/ai/grade/",
                {"image": _to_upload(blank_img, "blank.jpg")},
                format="multipart",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        transparent_img = Image.new("RGBA", (224, 224), color=(0, 0, 0, 0))
        ImageDraw.Draw(transparent_img).ellipse((80, 80, 140, 140), fill=(40, 140, 50, 255))
        self.assertEqual(
            self.client.post(
                "/api/lots/ai/grade/",
                {"image": _to_upload(transparent_img, "transparent.png", fmt="PNG")},
                format="multipart",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        extreme_img = Image.new("RGB", (400, 60), color=(225, 225, 225))
        ImageDraw.Draw(extreme_img).ellipse((170, 15, 230, 45), fill=(40, 140, 50))
        self.assertEqual(
            self.client.post(
                "/api/lots/ai/grade/",
                {"image": _to_upload(extreme_img, "banner.jpg")},
                format="multipart",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # 4. Out-of-distribution tests: bulk green, black cardamom, and non-cardamom inputs
        bulk_img = Image.new("RGB", (400, 400), (125, 85, 65))
        d_bulk = ImageDraw.Draw(bulk_img)
        for r in range(6):
            for c in range(6):
                x0, y0 = 30 + c * 58, 30 + r * 58
                d_bulk.ellipse((x0, y0, x0 + 46, y0 + 28), fill=(110 + (r * 7) % 40, 145, 70), outline=(65, 80, 40))

        black_img = Image.new("RGB", (400, 400), (225, 222, 215))
        d_black = ImageDraw.Draw(black_img)
        for r in range(7):
            for c in range(7):
                x0, y0 = 40 + c * 46, 40 + r * 46
                d_black.ellipse((x0, y0, x0 + 42, y0 + 32), fill=(62 + (c * 9) % 25, 45 + (r * 5) % 20, 38), outline=(30, 22, 18))

        non_cardamom_img = Image.new("RGB", (320, 320), (30, 60, 160))
        d_nc = ImageDraw.Draw(non_cardamom_img)
        for r in range(8):
            for c in range(8):
                if (r + c) % 2 == 0:
                    d_nc.rectangle((c * 40, r * 40, (c + 1) * 40, (r + 1) * 40), fill=(220, 60, 40))

        for label, ood_im in [
            ("bulk_green.jpg", bulk_img),
            ("black_cardamom.jpg", black_img),
            ("non_cardamom.jpg", non_cardamom_img),
        ]:
            ood_res = self.client.post(
                "/api/lots/ai/grade/",
                {"image": _to_upload(ood_im, label)},
                format="multipart",
            )
            self.assertEqual(ood_res.status_code, status.HTTP_200_OK)
            self.assertFalse(ood_res.data["supported"], f"{label} should be unsupported")
            self.assertTrue(ood_res.data["is_out_of_distribution"], f"{label} should be OOD")
            self.assertFalse(ood_res.data["prediction_reliable"])
            self.assertIsNone(ood_res.data["predicted_grade"])
            self.assertIsNone(ood_res.data["confidence"])
            self.assertIsNone(ood_res.data["class_probabilities"])
            self.assertTrue(ood_res.data["warning"])
            self.assertGreater(len(ood_res.data["ood_reasons"]), 0)

        # Also check real local OOD files if present in Downloads/media
        for real_ood_path in (
            Path(r"C:\Users\LOQ\Downloads\Green-Cardamom.jpg"),
            Path(r"C:\Users\LOQ\Downloads\bad.webp"),
            Path(__file__).resolve().parent.parent / "media" / "lots" / "njn2.jpeg",
        ):
            if real_ood_path.is_file():
                with real_ood_path.open("rb") as fh:
                    real_ood_res = self.client.post(
                        "/api/lots/ai/grade/",
                        {"image": SimpleUploadedFile(real_ood_path.name, fh.read(), content_type="image/jpeg")},
                        format="multipart",
                    )
                self.assertEqual(real_ood_res.status_code, status.HTTP_200_OK)
                self.assertFalse(real_ood_res.data["supported"])
                self.assertTrue(real_ood_res.data["is_out_of_distribution"])
                self.assertIsNone(real_ood_res.data["predicted_grade"])

        # 5. Supported images and valid variations (when local dataset is available)
        sample_prem = IMAGE_DATASET_DIR / "Premium" / "cardamomqv_premium_055.jpg"
        if sample_prem.is_file():
            for sample_path in (
                sample_prem,
                IMAGE_DATASET_DIR / "Standard" / "cardamomqv_standard_055.jpg",
                IMAGE_DATASET_DIR / "Substandard" / "cardamomqv_substandard_055.jpg",
                IMAGE_DATASET_DIR / "Defects" / "cardamomqv_defects_055.jpg",
            ):
                with sample_path.open("rb") as fh:
                    sup_res = self.client.post(
                        "/api/lots/ai/grade/",
                        {"image": SimpleUploadedFile(sample_path.name, fh.read(), content_type="image/jpeg")},
                        format="multipart",
                    )
                self.assertEqual(sup_res.status_code, status.HTTP_200_OK)
                self.assertTrue(sup_res.data["supported"], f"{sample_path.name} should be supported")
                self.assertFalse(sup_res.data["is_out_of_distribution"])
                self.assertIn(
                    sup_res.data["predicted_grade"],
                    ["Premium", "Standard", "Substandard", "Defects"],
                )
                self.assertGreater(sup_res.data["confidence"], 0)
                self.assertEqual(
                    set(sup_res.data["class_probabilities"].keys()),
                    {"Premium", "Standard", "Substandard", "Defects"},
                )
                self.assertIsNone(sup_res.data["warning"])

            # Valid image variations: horizontal flip, +15% brightness, and preserved EXIF orientation
            with Image.open(sample_prem) as orig_im:
                raw_rgb = orig_im.convert("RGB")
                exif_obj = orig_im.getexif()
                exif_bytes = exif_obj.tobytes() if exif_obj else None
                for var_name, var_im, var_exif in [
                    ("flipped.jpg", raw_rgb.transpose(Image.Transpose.FLIP_LEFT_RIGHT), None),
                    ("bright_15.jpg", ImageEnhance.Brightness(raw_rgb).enhance(1.15), None),
                    ("exif_tag6.jpg", raw_rgb.copy(), exif_bytes),
                ]:
                    var_res = self.client.post(
                        "/api/lots/ai/grade/",
                        {"image": _to_upload(var_im, var_name, exif=var_exif)},
                        format="multipart",
                    )
                    self.assertEqual(var_res.status_code, status.HTTP_200_OK)
                    self.assertTrue(var_res.data["supported"], f"{var_name} should remain supported")
                    self.assertFalse(var_res.data["is_out_of_distribution"])
                    self.assertIn(
                        var_res.data["predicted_grade"],
                        ["Premium", "Standard", "Substandard", "Defects"],
                    )
                if exif_bytes:
                    self.assertEqual(var_res.data["exif_orientation"], 6)
