import datetime
import os
import sys

import arrow
import stravalib
from gpxtrackposter import track_loader
from sqlalchemy import func

from polyline_processor import filter_out
from activity_routes import normalize_indoor_routes, recorded_route_to_restore
from activity_types import classify_activity, RUNNING_TYPES
from route_geometry import export_route, route_metadata
from synced_data_file_logger import save_synced_data_file_list

from .db import Activity, init_db, update_or_create_activity

IGNORE_BEFORE_SAVING = os.getenv("IGNORE_BEFORE_SAVING", False)


class Generator:
    def __init__(self, db_path):
        self.client = stravalib.Client()
        self.session = init_db(db_path)

        self.client_id = ""
        self.client_secret = ""
        self.refresh_token = ""
        self.only_run = False

    def set_strava_config(self, client_id, client_secret, refresh_token):
        self.client_id = client_id
        self.client_secret = client_secret
        self.refresh_token = refresh_token

    def check_access(self):
        response = self.client.refresh_access_token(
            client_id=self.client_id,
            client_secret=self.client_secret,
            refresh_token=self.refresh_token,
        )
        # Update the authdata object
        self.access_token = response["access_token"]
        self.refresh_token = response["refresh_token"]

        self.client.access_token = response["access_token"]
        print("Access ok")

    def sync(self, force):
        """
        Sync activities means sync from strava
        TODO, better name later
        """
        self.check_access()

        print("Start syncing")
        if force:
            filters = {"before": datetime.datetime.now(datetime.timezone.utc)}
        else:
            last_activity = self.session.query(func.max(Activity.start_date)).scalar()
            if last_activity:
                last_activity_date = arrow.get(last_activity)
                last_activity_date = last_activity_date.shift(days=-7)
                filters = {"after": last_activity_date.datetime}
            else:
                filters = {"before": datetime.datetime.now(datetime.timezone.utc)}

        for activity in self.client.get_activities(**filters):
            if self.only_run and activity.type != "Run":
                continue
            if IGNORE_BEFORE_SAVING:
                if activity.map and activity.map.summary_polyline:
                    activity.map.summary_polyline = filter_out(
                        activity.map.summary_polyline
                    )
            #  strava use total_elevation_gain as elevation_gain
            activity.elevation_gain = activity.total_elevation_gain
            activity.subtype = activity.type
            created = update_or_create_activity(self.session, activity)
            if created:
                sys.stdout.write("+")
            else:
                sys.stdout.write(".")
            sys.stdout.flush()
        self.session.commit()

    def sync_from_data_dir(self, data_dir, file_suffix="gpx", activity_title_dict={}):
        loader = track_loader.TrackLoader()
        tracks = loader.load_tracks(
            data_dir, file_suffix=file_suffix, activity_title_dict=activity_title_dict
        )
        print(f"load {len(tracks)} tracks")
        if not tracks:
            print("No tracks found.")
            return

        synced_files = []

        for t in tracks:
            created = update_or_create_activity(
                self.session, t.to_namedtuple(run_from=file_suffix)
            )
            if created:
                sys.stdout.write("+")
            else:
                sys.stdout.write(".")
            synced_files.extend(t.file_names)
            sys.stdout.flush()

        save_synced_data_file_list(synced_files)

        self.session.commit()

    def sync_from_app(self, app_tracks):
        if not app_tracks:
            print("No tracks found.")
            return
        print("Syncing tracks '+' means new track '.' means update tracks")
        synced_files = []
        for t in app_tracks:
            created = update_or_create_activity(self.session, t)
            if created:
                sys.stdout.write("+")
            else:
                sys.stdout.write(".")
            if "file_names" in t:
                synced_files.extend(t.file_names)
            sys.stdout.flush()

        self.session.commit()

    def restore_recorded_routes(self, previous_activities):
        previous_by_id = {
            activity["run_id"]: activity for activity in previous_activities
        }
        for activity in self.session.query(Activity).all():
            previous = previous_by_id.get(activity.run_id)
            if previous:
                restored = recorded_route_to_restore(previous, activity.to_dict())
                if restored:
                    activity.summary_polyline = restored["summary_polyline"]
                    activity.subtype = restored["subtype"]
                    if restored["location_country"]:
                        activity.location_country = restored["location_country"]
        # load() applies the configured geographic privacy filter before export.
        self.session.flush()

    def load(self):
        # Repair historical generic imports before filtering the running export.
        for activity in self.session.query(Activity).all():
            activity.type = classify_activity(
                activity.type, activity.name, activity.subtype, activity.source_type
            )
        self.session.flush()
        # if sub_type is not in the db, just add an empty string to it
        query = self.session.query(Activity).filter(
            (Activity.distance > 0.1) | (Activity.type == "Tennis")
        )
        if self.only_run:
            query = query.filter(Activity.type.in_(RUNNING_TYPES))

        activities = query.order_by(Activity.start_date_local)
        activity_list = []

        streak = 0
        last_date = None
        excluded_ids = set(os.getenv("EXCLUDE_ACTIVITY_IDS", "").split(",")) - {""}
        for activity in activities:
            if (
                str(activity.run_id) in excluded_ids
                or str(activity.run_id // 1000) in excluded_ids
            ):
                continue
            # Determine running streak.
            date = datetime.datetime.strptime(
                activity.start_date_local, "%Y-%m-%d %H:%M:%S"  # type: ignore
            ).date()
            if last_date is None:
                streak = 1
            elif date == last_date:
                pass
            elif date == last_date + datetime.timedelta(days=1):
                streak += 1
            else:
                assert date > last_date
                streak = 1
            activity.streak = streak  # type: ignore
            last_date = date
            exported_activity = activity.to_dict()
            exported_activity.update(
                route_metadata(activity.summary_polyline, activity.distance)
            )
            exported_activity["summary_polyline"] = export_route(
                activity.summary_polyline, apply_privacy=not IGNORE_BEFORE_SAVING
            )
            activity_list.append(exported_activity)

        activity_list = self._fix_indoor_locations(activity_list)

        # Remove legacy synthesized routes from explicitly indoor activities.
        for a in activity_list:
            if a.get("subtype") == "indoor":
                db_activity = self.session.get(Activity, a["run_id"])
                if db_activity:
                    if db_activity.subtype != "indoor":
                        db_activity.subtype = "indoor"
                    db_activity.summary_polyline = ""
        self.session.commit()

        return activity_list

    @staticmethod
    def _fix_indoor_locations(activity_list):
        return normalize_indoor_routes(activity_list)

    def get_old_tracks_ids(self):
        try:
            activities = self.session.query(Activity).all()
            return [str(a.run_id) for a in activities]
        except Exception as e:
            # pass the error
            print(f"something wrong with {str(e)}")
            return []

    def get_old_tracks_dates(self):
        try:
            activities = (
                self.session.query(Activity)
                .order_by(Activity.start_date_local.desc())
                .all()
            )
            return [str(a.start_date_local) for a in activities]
        except Exception as e:
            # pass the error
            print(f"something wrong with {str(e)}")
            return []
