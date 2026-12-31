"""Integration checks use an isolated SQLite database and no network."""

import datetime
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
import polyline
import polyline_processor
from generator import Generator
from generator.db import Activity


class RouteExportTest(unittest.TestCase):
    def setUp(self):
        self.points = [
            (31.2, 121.4),
            (31.21, 121.42),
            (31.23, 121.41),
            (31.25, 121.43),
            (31.26, 121.45),
        ]
        self.gps = polyline.encode(self.points)

    def test_disabled_privacy_filter_preserves_every_point(self):
        with patch.multiple(
            polyline_processor,
            IGNORE_START_END_RANGE=0,
            IGNORE_RANGE=0,
            IGNORE_POLYLINE=[],
        ):
            self.assertEqual(polyline_processor.filter_out(self.gps), self.gps)
            self.assertEqual(polyline_processor.filter_out(""), "")

    def test_privacy_filter_hides_short_tracks_entirely(self):
        self.assertEqual(polyline_processor.start_end_hiding(self.points, 100), [])
        trimmed = polyline_processor.start_end_hiding(self.points, 0.1)
        self.assertEqual(trimmed, self.points[1:-1])

    def test_repeated_export_preserves_source_gps_and_recovers_missing_routes(self):
        with tempfile.TemporaryDirectory() as directory:
            generator = Generator(str(Path(directory) / "test.db"))
            for identifier, name, subtype, route in [
                (1, "Shanghai Running", "indoor", ""),
                (2, "Treadmill Running", "indoor", self.gps),
                (3, "Missing GPS Run", "", ""),
            ]:
                generator.session.add(
                    Activity(
                        run_id=identifier,
                        name=name,
                        type="Run",
                        subtype=subtype,
                        summary_polyline=route,
                        distance=5000,
                        moving_time=datetime.timedelta(minutes=30),
                        start_date="2026-01-01 00:00:00",
                        start_date_local=f"2026-01-0{identifier} 08:00:00",
                    )
                )
            generator.session.commit()
            generator.restore_recorded_routes(
                [
                    {
                        "run_id": 1,
                        "name": "Shanghai Running",
                        "subtype": "",
                        "summary_polyline": self.gps,
                        "location_country": "Shanghai",
                    }
                ]
            )
            with patch.multiple(
                polyline_processor,
                IGNORE_START_END_RANGE=0.1,
                IGNORE_RANGE=0,
                IGNORE_POLYLINE=[],
            ):
                first, second = generator.load(), generator.load()
            self.assertEqual(first, second)
            self.assertEqual(
                polyline.decode(first[0]["summary_polyline"]), self.points[1:-1]
            )
            self.assertEqual(
                generator.session.get(Activity, 1).summary_polyline, self.gps
            )
            self.assertEqual(first[1]["summary_polyline"], "")
            self.assertEqual(first[1]["distance"], 5000)
            self.assertEqual(first[2]["subtype"], "")
            self.assertEqual(first[2]["summary_polyline"], "")
            generator.session.close()


if __name__ == "__main__":
    unittest.main()
