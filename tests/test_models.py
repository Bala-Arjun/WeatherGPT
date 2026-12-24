import json
import unittest
from train import REGIONS, DATA, region_for, dataset


class ReportTests(unittest.TestCase):
    def test_all_regions(self):
        report = json.loads((DATA.parent / "static/evaluation.json").read_text())
        for name, (lat, lon) in REGIONS.items():
            with self.subTest(name=name):
                self.assertEqual(region_for({"latitude": lat, "longitude": lon}), name)
                data = json.loads((DATA / (name.lower() + ".json")).read_text())
                _, target, split = dataset(data)
                self.assertEqual(data["time"][split + 7], "2023-01-01")
                entry = report[name]
                self.assertEqual(sum(entry["observed"]), sum(target[split:]))
                self.assertAlmostEqual(sum(entry["importance"]), 1, places=3)
                self.assertEqual(len(entry["models"]), 3)
                for model in entry["models"]:
                    tn, fp, fn, tp = model["confusion"]
                    self.assertEqual(tn + fp + fn + tp, len(target) - split)
                    self.assertEqual(fp + tp, sum(model["predicted"]))
                    self.assertEqual(fn + tp, sum(entry["observed"]))
                    self.assertEqual(model["curve"][0], [0, 0])
                    self.assertEqual(model["curve"][-1], [1, 1])

    def test_outside_regions(self):
        self.assertIsNone(region_for({"latitude": 0, "longitude": 0}))
