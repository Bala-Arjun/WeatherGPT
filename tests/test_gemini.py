import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import requests
import app
import gemini


class IntegrationTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.data = self.client.get("/api/sample").json
        self.url = "/api/assistant?lat=17.385&lon=78.486"
        self.body = dict(
            lang="te",
            unit="C",
            place="Hyderabad",
            text="రేపు వర్షం పడుతుందా?",
            analysis="Forecast",
            day=1,
            time=self.data["current"]["time"],
            history=[dict(role="user", text="Today's weather?")],
        )
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.env = Path(temp.name) / ".env"
        for mock in (
            patch.object(gemini, "ENV_FILE", self.env),
            patch.dict(os.environ, {"GEMINI_API_KEY": ""}),
            patch.object(app, "cached", return_value=self.data),
        ):
            mock.start()
            self.addCleanup(mock.stop)
        self.key = "test-only-placeholder"
        self.env.write_text("GEMINI_API_KEY=" + self.key)

    @patch("gemini.requests.post")
    def test_hot_reload_and_missing_key(self, post):
        self.assertEqual(self.client.get("/api/assistant").json, {"configured": True})
        self.env.write_text("GEMINI_API_KEY=")
        self.assertFalse(self.client.get("/api/assistant").json["configured"])
        self.assertEqual(
            self.client.post(self.url, json=self.body).json["reason"], "missing"
        )
        post.assert_not_called()

    @patch("gemini.requests.post")
    def test_only_public_output(self, post):
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            "status": "completed",
            "steps": [
                {"type": "thought", "content": [{"type": "text", "text": "private"}]},
                {
                    "type": "model_output",
                    "content": [
                        {"type": "text", "text": "Hyderabad"},
                        {"type": "text", "text": " forecast"},
                    ],
                },
            ],
        }
        result = self.client.post(self.url, json=self.body)
        self.assertEqual(
            result.json, {"source": "gemini", "answer": "Hyderabad forecast"}
        )
        args = post.call_args.kwargs
        self.assertEqual(args["headers"]["x-goog-api-key"], self.key)
        self.assertFalse(args["json"]["store"])
        facts = json.loads(args["json"]["input"])
        self.assertEqual(facts["language"], "Telugu")
        self.assertEqual(facts["daily"], self.data["daily"])
        self.assertEqual(facts["recent_conversation"], self.body["history"])
        self.assertNotIn("latitude", facts)
        self.assertNotIn(self.key, args["json"]["input"])

    def test_resolved_time_context(self):
        facts = gemini.context(dict(self.body, day=3, hour=17), self.data)
        self.assertEqual(facts["requested_date"], self.data["daily"]["time"][3])
        self.assertEqual(facts["requested_hour"], 17)
        self.assertIn(
            facts["requested_date"] + "T17:00", [row[0] for row in facts["hourly"]]
        )
        facts = gemini.context(dict(self.body, window=48), self.data)
        self.assertEqual(facts["window_hours"], 48)
        self.assertEqual(len(facts["hourly"]), 48)

    @patch("gemini.requests.post")
    def test_fallback(self, post):
        for status in [400, 401, 403, 404, 429, 500, 200]:
            post.return_value.status_code = status
            post.return_value.json.return_value = {}
            reply = self.client.post(self.url, json=self.body)
            self.assertEqual(reply.json["source"], "local")
            self.assertNotIn(self.key, reply.text)
        post.side_effect = requests.Timeout()
        self.assertEqual(
            self.client.post(self.url, json=self.body).json["source"], "local"
        )

    @patch("gemini.requests.post")
    def test_private_file_and_bad_input(self, post):
        self.assertEqual(self.client.get("/.env").status_code, 404)
        self.assertEqual(self.client.post(self.url, json={}).status_code, 400)
        self.assertEqual(
            self.client.post(
                self.url, json=self.body, headers={"Sec-Fetch-Site": "cross-site"}
            ).status_code,
            403,
        )
        post.assert_not_called()
