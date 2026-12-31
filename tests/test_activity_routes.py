import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
from activity_routes import normalize_indoor_routes, recorded_route_to_restore


class ActivityRoutesTest(unittest.TestCase):
    def test_missing_gps_does_not_invent_a_route_or_indoor_classification(self):
        outdoor = {
            "run_id": 1,
            "name": "Running",
            "summary_polyline": "recorded",
            "subtype": "",
        }
        missing = {
            "run_id": 2,
            "name": "Running",
            "summary_polyline": "",
            "subtype": "",
            "distance": 5000,
        }
        self.assertEqual(
            normalize_indoor_routes([outdoor, missing]), [outdoor, missing]
        )

    def test_indoor_activity_retains_metrics_without_a_synthetic_route(self):
        indoor = {
            "run_id": 2,
            "name": "Treadmill Running",
            "summary_polyline": "synthetic",
            "distance": 10000,
        }
        result = normalize_indoor_routes([indoor])[0]
        self.assertEqual(result["summary_polyline"], "")
        self.assertEqual(result["distance"], 10000)
        self.assertEqual(indoor["summary_polyline"], "synthetic")

    def test_previous_recorded_gps_recovers_a_route_lost_during_sync(self):
        previous = {
            "summary_polyline": "recorded",
            "subtype": "",
            "location_country": "Shanghai",
        }
        for current in [
            {"summary_polyline": ""},
            {"summary_polyline": "synthetic", "subtype": "indoor"},
        ]:
            self.assertEqual(
                recorded_route_to_restore(previous, current)["summary_polyline"],
                "recorded",
            )
        self.assertIsNone(
            recorded_route_to_restore(previous, {"summary_polyline": "new GPS"})
        )
        self.assertIsNone(
            recorded_route_to_restore(previous, {"name": "Treadmill Running"})
        )
        self.assertIsNone(
            recorded_route_to_restore(previous, {"name": "Indoor Cycling"})
        )
        self.assertIsNone(recorded_route_to_restore(previous, {"subtype": "treadmill"}))
        self.assertIsNone(
            recorded_route_to_restore({**previous, "subtype": "indoor"}, {})
        )


if __name__ == "__main__":
    unittest.main()
