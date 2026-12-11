from django.contrib.auth.models import User
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Profile


class AdminAccountApiTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username="admin_test",
            email="admin@example.com",
            password="password123",
        )
        self.farmer = User.objects.create_user(
            username="farmer_test",
            email="farmer@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.farmer, phone="9876543210", role="farmer")

        self.buyer = User.objects.create_user(
            username="buyer_test",
            email="buyer@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.buyer, phone="9123456780", role="buyer")

    def test_profile_returns_role_and_id(self):
        self.client.force_authenticate(user=self.farmer)
        res = self.client.get("/api/accounts/profile/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["role"], "farmer")
        self.assertEqual(res.data["id"], self.farmer.id)

    def test_admin_can_list_and_delete_users(self):
        self.client.force_authenticate(user=self.admin)
        list_res = self.client.get("/api/accounts/admin/users/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 2)

        del_res = self.client.delete(
            f"/api/accounts/admin/users/{self.buyer.id}/delete/"
        )
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertFalse(User.objects.filter(pk=self.buyer.id).exists())

        list_after = self.client.get("/api/accounts/admin/users/")
        self.assertEqual(len(list_after.data), 1)
        self.assertEqual(list_after.data[0]["username"], "farmer_test")

    def test_non_admin_cannot_access_admin_users(self):
        self.client.force_authenticate(user=self.farmer)
        res = self.client.get("/api/accounts/admin/users/")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
