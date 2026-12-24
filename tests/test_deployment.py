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

    @patch("gemini.read_key", return_value="testonly")
    @patch("gemini.generate", return_value=("Forecast", None))
    def test_browser_fallback(self, generate, key):
        forecast = self.client.get("/api/sample").json
        for group in ("daily", "hourly"):
            for values in forecast[group].values():
                values.extend(values[:])
        coords = "?lat=17.385&lon=78.486"
        result = self.client.post("/api/weather" + coords, json=forecast)
        self.assertEqual(result.status_code, 200)
        self.assertIn("ml", result.json)
        self.assertNotIn("sample", result.json)
        payload = dict(
            text="weather",
            lang="en",
            unit="C",
            analysis="temperature",
            place="Hyderabad",
            time=forecast["current"]["time"],
            snapshot=result.json["snapshot"],
        )
        self.assertEqual(
            self.client.post("/api/assistant" + coords, json=payload).json["source"],
            "gemini",
        )
        payload["snapshot"] = "other"
        self.assertEqual(
            self.client.post("/api/assistant" + coords, json=payload).json["source"],
            "local",
        )
        forecast["current"]["temperature_2m"] = "no"
        self.assertEqual(
            self.client.post("/api/weather" + coords, json=forecast).status_code, 400
        )
