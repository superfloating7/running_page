import sys
import unittest
from pathlib import Path
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import polyline
import gpxpy.gpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
import polyline_processor
from route_geometry import export_route, route_metadata, route_length
from rebuild_garmin_snapshot import rebuild_activity
from gpxtrackposter.track import Track


class RouteGeometryTest(unittest.TestCase):
    def test_empty_gpx_recovers_original_fit_without_changing_activity_identity_or_totals(
        self,
    ):
        summary = {
            "activityId": 123,
            "activityName": "Half marathon",
            "activityTypeDTO": {"typeKey": "running"},
            "metadataDTO": {"hasPolyline": True},
            "summaryDTO": {
                "startTimeGMT": "2025-04-20T00:00:00.000Z",
                "startTimeLocal": "2025-04-20T08:00:00.000",
                "distance": 21097.5,
                "duration": 7200,
            },
        }
        saved = {42: {"run_id": 42, "garmin_id": 123, "location_country": "Shanghai"}}
        points = [(31.2, 121.4), (31.3, 121.4), (31.3, 121.51)]
        with patch("rebuild_garmin_snapshot.original_fit_points", return_value=points):
            with patch.multiple(
                polyline_processor,
                IGNORE_START_END_RANGE=0,
                IGNORE_RANGE=0,
                IGNORE_POLYLINE=[],
            ):
                activity, count = rebuild_activity(
                    summary, b"<gpx><trk><trkseg/></trk></gpx>", saved, b"original ZIP"
                )
        self.assertEqual(activity["run_id"], 42)
        self.assertEqual(activity["distance"], 21097.5)
        self.assertEqual(activity["route_source"], "fit")
        self.assertEqual(activity["route_status"], "recorded")
        self.assertEqual(activity["location_country"], "Shanghai")
        self.assertEqual(count, 3)
        self.assertEqual(polyline.decode(activity["summary_polyline"]), points)

    def test_gpx_import_keeps_dense_source_for_future_privacy_exports(self):
        gpx = gpxpy.gpx.GPX()
        track = gpxpy.gpx.GPXTrack(name="Straight run")
        track.type = "running"
        segment = gpxpy.gpx.GPXTrackSegment()
        start = datetime(2026, 1, 2, tzinfo=timezone.utc)
        segment.points = [
            gpxpy.gpx.GPXTrackPoint(
                31.2 + i * 0.00001, 121.4, time=start + timedelta(seconds=i)
            )
            for i in range(501)
        ]
        track.segments.append(segment)
        gpx.tracks.append(track)
        imported = Track()
        imported._load_gpx_data(gpx)
        self.assertEqual(len(polyline.decode(imported.polyline_str)), 501)
        with patch.multiple(
            polyline_processor,
            IGNORE_START_END_RANGE=0.01,
            IGNORE_RANGE=0,
            IGNORE_POLYLINE=[],
        ):
            exported = export_route(imported.polyline_str)
        self.assertGreater(
            route_length(polyline.decode(exported)), imported.length * 0.95
        )

    def test_privacy_precedes_simplification_on_a_straight_route(self):
        points = [(31.2 + i * 0.0001, 121.4) for i in range(501)]
        original = polyline.encode(points)
        with patch.multiple(
            polyline_processor,
            IGNORE_START_END_RANGE=0.01,
            IGNORE_RANGE=0,
            IGNORE_POLYLINE=[],
        ):
            first = export_route(original)
            second = export_route(original)
        self.assertEqual(first, second)
        displayed = polyline.decode(first)
        self.assertGreater(route_length(displayed), route_length(points) * 0.99)
        self.assertNotEqual(displayed[0], points[0])
        self.assertNotEqual(displayed[-1], points[-1])
        self.assertEqual(len(polyline.decode(original)), 501)

    def test_partial_gps_is_distinguished_from_missing_and_complete_gps(self):
        route = polyline.encode([(31.2, 121.4), (31.21, 121.4)])
        self.assertEqual(route_metadata(route, 5000)["route_status"], "partial")
        self.assertEqual(route_metadata(route, 1100)["route_status"], "recorded")
        self.assertEqual(route_metadata("", 5000)["route_status"], "missing")

    def test_fresh_source_recovers_outdoor_gps_without_retaining_legacy_indoor_marker(
        self,
    ):
        summary = {
            "activityId": 123,
            "activityName": "Morning run",
            "activityTypeDTO": {"typeKey": "running"},
            "summaryDTO": {
                "startTimeGMT": "2026-01-02T00:00:00.000Z",
                "startTimeLocal": "2026-01-02T08:00:00.000",
                "distance": 1100,
                "duration": 360,
                "movingDuration": 350,
                "elapsedDuration": 400,
                "averageHR": 150,
            },
        }
        gpx = b'<gpx><trk><trkseg><trkpt lat="31.2" lon="121.4"><time>2026-01-02T00:00:00Z</time></trkpt><trkpt lat="31.21" lon="121.4"><time>2026-01-02T00:06:00Z</time></trkpt></trkseg></trk></gpx>'
        identifier = 1767312000000
        with patch.multiple(
            polyline_processor,
            IGNORE_START_END_RANGE=0,
            IGNORE_RANGE=0,
            IGNORE_POLYLINE=[],
        ):
            activity, count = rebuild_activity(
                summary,
                gpx,
                {
                    identifier: {
                        "run_id": identifier,
                        "subtype": "indoor",
                        "location_country": "Shanghai",
                    }
                },
            )
        self.assertEqual(activity["run_id"], identifier)
        self.assertEqual(activity["subtype"], "")
        self.assertEqual(activity["route_status"], "recorded")
        self.assertEqual(activity["location_country"], "Shanghai")
        self.assertEqual(count, 2)
        self.assertEqual(activity["distance"], 1100)
        self.assertEqual(activity["elapsed_time"], "0:06:40")
        summary["activityTypeDTO"]["typeKey"] = "tennis_v2"
        summary["summaryDTO"]["distance"] = 0
        tennis, count = rebuild_activity(summary, b"", {})
        self.assertEqual(tennis["type"], "Tennis")
        self.assertEqual(tennis["elapsed_time"], "0:06:40")
        self.assertEqual(tennis["summary_polyline"], "")
        self.assertEqual(count, 0)


if __name__ == "__main__":
    unittest.main()
