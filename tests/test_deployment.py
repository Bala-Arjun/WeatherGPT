import os
import unittest
from unittest.mock import patch

import app


@patch.dict(os.environ, {"WEATHERGPT_HOSTED": "1"})
class DeploymentTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        app.usage.clear()

    def test_health_and_privacy(self):
        response = self.client.get("/healthz")
        self.assertEqual(response.json, {"status": "ok"})
        self.assertEqual(
            self.client.get("/api/sample").headers["Cache-Control"], "no-store"
        )
        self.assertEqual(self.client.get("/.env").status_code, 404)
        self.assertEqual(self.client.get("/.git/config").status_code, 404)

    def test_provider_limit(self):
        for _ in range(20):
            self.assertEqual(self.client.get("/api/places?q=a").status_code, 200)
        self.assertEqual(self.client.get("/api/places?q=a").status_code, 429)
        self.assertEqual(self.client.get("/healthz").status_code, 200)
