import json
import unittest
from unittest.mock import patch
import requests
import app
from train import DATA, train


class WeatherTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        app.cache.clear()

    def test_languages(self):
        for query, intent in [
            ("Will it rain today?", "rain"),
            ("రేపు వర్షం పడుతుందా?", "rain"),
            ("कल बारिश होगी?", "rain"),
            ("Best time to go outside?", "plan"),
            ("సూర్యాస్తమయం ఎప్పుడు?", "sun"),
            ("सप्ताह का मौसम", "week"),
            ("Is it sunny in Hyderabad?", "general"),
            ("When can I play cricket?", "plan"),
            ("UV index", "uv"),
            ("hourly forecast", "hourly"),
            ("सूर्योदय कब होगा?", "sun"),
            ("alerts", "alerts"),
            ("climate trends", "climate"),
        ]:
            with self.subTest(query=query):
                resp = self.client.post("/api/parse", json={"text": query})
                self.assertEqual(resp.json["intent"], intent)

    def test_dates_and_locations(self):
        result = app.parse("Rain tomorrow in Hyderabad at 5 pm")
        self.assertEqual(
            (result["intent"], result["city"], result["hour"], result["day"]),
            ("rain", "Hyderabad", 17, 1),
        )
        self.assertEqual(app.parse("Weather in Pune day after tomorrow")["day"], 2)
        self.assertEqual(
            app.parse("weather in Coimbatore tomorrow")["city"], "Coimbatore"
        )
        self.assertEqual(app.parse("what about tomorrow?")["follow"], True)
        self.assertEqual(app.parse("weather next week")["intent"], "range")

    def test_invalid_input(self):
        self.assertEqual(
            self.client.get("/api/weather?lat=100&lon=20").status_code, 400
        )
        self.assertEqual(
            self.client.get("/api/weather?lat=nan&lon=20").status_code, 400
        )
        self.assertEqual(
            self.client.post("/api/parse", json={"text": ""}).status_code, 400
        )

    @patch("app.get", side_effect=requests.Timeout())
    def test_no_fake_live_weather(self, provider):
        self.assertEqual(self.client.get("/api/weather?lat=17&lon=78").status_code, 503)
        self.assertTrue(self.client.get("/api/sample").json["sample"])

    @patch("app.get")
    def test_forecast_cache_and_shape(self, provider):
        snapshot = self.client.get("/api/sample").json
        for group in ["daily", "hourly"]:
            for k, values in snapshot[group].items():
                snapshot[group][k] = values + values
        provider.return_value = snapshot
        for _ in range(2):
            data = self.client.get("/api/weather?lat=17.385&lon=78.486").json
            self.assertEqual(len(data["daily"]["time"]), 7)
            self.assertEqual(len(data["hourly"]["time"]), 168)
            self.assertTrue(0 <= data["ml"]["tomorrow"] <= 100)
        self.assertEqual(provider.call_count, 1)

    def test_holdout(self):
        data = json.loads((DATA / "hyderabad.json").read_text())
        _, scores = train(data)
        self.assertEqual(scores["test_days"], 1096)
        self.assertLess(scores["brier"], scores["baseline_brier"])


if __name__ == "__main__":
    unittest.main()
