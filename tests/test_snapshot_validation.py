import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
from rebuild_garmin_snapshot import validate_existing_activities


class SnapshotValidationTest(unittest.TestCase):
    def test_missing_records_stop_daily_refresh(self):
        with self.assertRaisesRegex(ValueError, "missing from snapshot"):
            validate_existing_activities([{"run_id": 12000}], [], set())

    def test_complete_gps_cannot_silently_disappear(self):
        old = {"run_id": 12000, "route_status": "recorded"}
        for status in ["missing", "partial"]:
            with self.subTest(status=status), self.assertRaisesRegex(ValueError, "GPS"):
                validate_existing_activities(
                    [old], [{**old, "route_status": status}], set()
                )

    def test_explicit_legacy_exclusions_and_originally_missing_gps_are_allowed(self):
        validate_existing_activities([{"run_id": 12000}], [], {"12"})
        no_gps = {"run_id": 13000, "route_status": "missing"}
        validate_existing_activities([no_gps], [no_gps], set())


if __name__ == "__main__":
    unittest.main()
