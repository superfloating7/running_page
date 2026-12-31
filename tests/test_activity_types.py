import datetime
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
from activity_types import classify_activity
from garmin_sync import add_summary_info, get_garmin_summary_infos
from generator import Generator
from generator.db import Activity, init_db, update_or_create_activity
from gpxtrackposter.track import Track
from gpxtrackposter.track_loader import TrackLoader


class ActivityTypesTest(unittest.TestCase):
    def test_source_type_overrides_a_generic_file_type_or_misleading_title(self):
        self.assertEqual(
            classify_activity("Run", "Evening session", source_type="tennis_v2"),
            "Tennis",
        )
        self.assertEqual(
            classify_activity("Run", "Tennis", source_type="running"), "Run"
        )
        self.assertEqual(
            classify_activity("racket", subtype="tennis", source_type="racket"),
            "Tennis",
        )
        self.assertEqual(classify_activity("Run", "Minhang Tennis"), "Tennis")
        self.assertEqual(classify_activity("Run", "网球训练"), "Tennis")
        self.assertEqual(classify_activity("tennis_v2", "Lunch break"), "Tennis")
        self.assertEqual(classify_activity(None, "Evening session"), "Other")
        self.assertEqual(classify_activity("paddelball", "Court session"), "paddelball")

    def test_garmin_tennis_type_survives_download_gpsless_parse_and_database_export(
        self,
    ):
        summary = {
            "activityName": "Evening session",
            "activityTypeDTO": {"typeKey": "tennis_v2"},
            "summaryDTO": {
                "distance": 0,
                "averageHR": 130,
                "averageSpeed": 0,
                "startTimeGMT": "2026-12-30T10:00:00Z",
                "duration": 3600,
                "movingDuration": 0,
                "elapsedDuration": 3600,
            },
        }
        metadata = get_garmin_summary_infos(summary, "123")
        gpx = b'<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="test"><trk><name>Running</name><type>running</type></trk></gpx>'
        enriched = add_summary_info(gpx, metadata)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "123.gpx"
            path.write_bytes(enriched)
            track = Track()
            track.load_gpx(str(path))
            self.assertEqual(track.type, "Tennis")
            self.assertEqual(track.source_type, "tennis_v2")
            self.assertEqual(track.track_name, "Evening session")
            loader = TrackLoader()
            with (
                patch.object(
                    loader, "_load_data_tracks", return_value={str(path): track}
                ),
                patch.object(loader, "_list_data_files", return_value=[str(path)]),
            ):
                self.assertEqual(len(loader.load_tracks(directory)), 1)
            generator = Generator(str(Path(directory) / "test.db"))
            self.assertTrue(
                update_or_create_activity(generator.session, track.to_namedtuple())
            )
            generator.session.commit()
            exported = generator.load()
            self.assertEqual(len(exported), 1)
            self.assertEqual(exported[0]["type"], "Tennis")
            self.assertEqual(exported[0]["source_type"], "tennis_v2")
            self.assertEqual(exported[0]["elapsed_time"], "1:00:00")
            generator.only_run = True
            self.assertEqual(generator.load(), [])
            generator.session.close()

    def test_export_repairs_legacy_tennis_before_running_filter(self):
        with tempfile.TemporaryDirectory() as directory:
            generator = Generator(str(Path(directory) / "test.db"))
            for identifier, name, kind in [
                (1, "Tennis", "Run"),
                (2, "Morning Run", "Run"),
                (3, "Trail Running", "trail_running"),
            ]:
                generator.session.add(
                    Activity(
                        run_id=identifier,
                        name=name,
                        type=kind,
                        subtype="",
                        distance=5000,
                        moving_time=datetime.timedelta(minutes=30),
                        start_date_local=f"2026-01-0{identifier} 08:00:00",
                    )
                )
            generator.session.commit()
            generator.only_run = True
            records = generator.load()
            self.assertEqual([record["run_id"] for record in records], [2, 3])
            self.assertEqual(generator.session.get(Activity, 1).type, "Tennis")
            generator.session.close()

    def test_existing_database_adds_source_type_without_losing_rows(self):
        import sqlite3

        with tempfile.TemporaryDirectory() as directory:
            path = str(Path(directory) / "old.db")
            with sqlite3.connect(path) as connection:
                connection.execute(
                    "CREATE TABLE activities (run_id INTEGER PRIMARY KEY, name VARCHAR)"
                )
                connection.execute("INSERT INTO activities VALUES (1, 'Tennis')")
            session = init_db(path)
            self.assertEqual(session.get(Activity, 1).name, "Tennis")
            self.assertIsNone(session.get(Activity, 1).source_type)
            session.close()


if __name__ == "__main__":
    unittest.main()
