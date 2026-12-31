"""Rebuild a local preview from an isolated, freshly downloaded snapshot."""

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import xml.etree.ElementTree as ET
from io import BytesIO
import zipfile

import polyline

from activity_types import classify_activity, RUNNING_TYPES
from route_geometry import export_route, route_metadata


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def original_fit_points(original_bytes):
    from garmin_fit_sdk import Decoder, Stream

    with zipfile.ZipFile(BytesIO(original_bytes)) as archive:
        names = [name for name in archive.namelist() if name.lower().endswith(".fit")]
        if len(names) != 1:
            raise ValueError("Expected one original FIT activity")
        messages, errors = Decoder(
            Stream.from_byte_array(bytearray(archive.read(names[0])))
        ).read()
    if errors:
        raise ValueError("Original FIT failed validation")
    points = []
    for record in messages.get("record_mesgs", []):
        lat, lon = record.get("position_lat"), record.get("position_long")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        lat, lon = lat * 180 / 2**31, lon * 180 / 2**31
        if (
            math.isfinite(lat)
            and math.isfinite(lon)
            and abs(lat) <= 90
            and abs(lon) <= 180
        ):
            points.append((lat, lon))
    return points


def rebuild_activity(summary, gpx_bytes, previous_by_id, original_bytes=None):
    metrics = summary["summaryDTO"]
    source_type = summary["activityTypeDTO"]["typeKey"]
    name = summary.get("activityName", "")
    kind = classify_activity(source_type, name, source_type=source_type)
    start = timestamp(metrics["startTimeGMT"])
    points = []
    first_time = None
    route_source = "gpx"
    if gpx_bytes:
        root = ET.fromstring(gpx_bytes)
        for point in root.findall(".//{*}trkpt"):
            lat, lon = float(point.attrib["lat"]), float(point.attrib["lon"])
            if (
                math.isfinite(lat)
                and math.isfinite(lon)
                and abs(lat) <= 90
                and abs(lon) <= 180
            ):
                points.append((lat, lon))
                first_time = first_time or point.findtext("{*}time")
    if len(points) < 2 and original_bytes:
        points = original_fit_points(original_bytes)
        route_source = "fit"
    # Existing saved links use the first recorded GPS timestamp when available.
    identifier = (
        int(timestamp(first_time).timestamp() * 1000)
        if first_time
        else int(start.timestamp() * 1000)
    )
    previous = previous_by_id.get(identifier) or next(
        (
            a
            for a in previous_by_id.values()
            if a.get("garmin_id") == summary["activityId"]
        ),
        {},
    )
    identifier = previous.get("run_id", identifier)
    indoor = source_type in {
        "treadmill_running",
        "virtual_run",
        "virtualrun",
        "indoor_cycling",
    }
    raw = polyline.encode(points) if points and not indoor else ""
    distance = float(metrics.get("distance") or 0)
    moving_seconds = metrics.get("movingDuration")
    moving_seconds = (
        metrics.get("duration") or 0 if moving_seconds is None else moving_seconds
    )
    elapsed_seconds = metrics.get("elapsedDuration") or metrics.get("duration") or 0
    result = {
        "run_id": identifier,
        "garmin_id": summary["activityId"],
        "name": name,
        "distance": distance,
        "moving_time": str(timedelta(seconds=moving_seconds)),
        "elapsed_time": str(timedelta(seconds=elapsed_seconds)),
        "type": kind,
        "source_type": source_type,
        "subtype": "indoor" if indoor else "",
        "start_date": start.strftime("%Y-%m-%d %H:%M:%S"),
        "start_date_local": timestamp(metrics["startTimeLocal"]).strftime(
            "%Y-%m-%d %H:%M:%S"
        ),
        "location_country": previous.get("location_country")
        or summary.get("locationName")
        or "",
        "average_heartrate": metrics.get("averageHR"),
        "average_speed": metrics.get("averageSpeed")
        or (distance / moving_seconds if moving_seconds else 0),
        "elevation_gain": metrics.get("elevationGain"),
        "summary_polyline": export_route(raw),
        "route_source": route_source if raw else None,
        **route_metadata(raw, distance),
    }
    return result, len(points)


def rebuild(
    snapshot_dir, previous_file, output_file, recovery_dir=None, require_existing=False
):
    report = json.loads((snapshot_dir / "download-report.json").read_text())
    if report["failures"]:
        raise ValueError(
            "Snapshot has failed downloads; review before replacing page data"
        )
    previous = json.loads(previous_file.read_text())
    previous_by_id = {a["run_id"]: a for a in previous}
    excluded = set(os.environ.get("EXCLUDE_ACTIVITY_IDS", "").split(",")) - {""}
    excluded_ids = []
    activities, audit = [], []
    summary_paths = sorted((snapshot_dir / "summaries").glob("*.json"))
    if len(summary_paths) != report["activities"]:
        raise ValueError("Snapshot summary count does not match download report")
    for summary_path in summary_paths:
        summary = json.loads(summary_path.read_text())
        raw_path = snapshot_dir / "gpx" / (summary_path.stem + ".gpx")
        original_path = (
            (recovery_dir or snapshot_dir) / "original" / (summary_path.stem + ".zip")
        )
        activity, point_count = rebuild_activity(
            summary,
            raw_path.read_bytes(),
            previous_by_id,
            original_path.read_bytes() if original_path.exists() else None,
        )
        if (
            summary.get("metadataDTO", {}).get("hasPolyline")
            and activity["type"] in RUNNING_TYPES
            and activity["subtype"] != "indoor"
            and activity["route_status"] == "missing"
        ):
            raise ValueError(
                f"Garmin reports GPS for {summary['activityId']} but no route was recovered; download the original FIT"
            )
        # Older local exclusions used timestamp IDs; honor those as well as
        # Garmin IDs so a full refresh does not reintroduce excluded activities.
        identifiers = {
            str(activity["garmin_id"]),
            str(activity["run_id"]),
            str(activity["run_id"] // 1000),
        }
        if identifiers & excluded:
            excluded_ids.append(activity["garmin_id"])
            continue
        activities.append(activity)
        if activity["type"] in RUNNING_TYPES:
            before = previous_by_id.get(activity["run_id"], {})
            audit.append(
                {
                    "run_id": activity["run_id"],
                    "garmin_id": summary["activityId"],
                    "date": activity["start_date_local"][:10],
                    "distance": activity["distance"],
                    "source_points": point_count,
                    "route_source": activity["route_source"],
                    "old_points": (
                        len(polyline.decode(before["summary_polyline"]))
                        if before.get("summary_polyline")
                        else 0
                    ),
                    "exported_points": (
                        len(polyline.decode(activity["summary_polyline"]))
                        if activity["summary_polyline"]
                        else 0
                    ),
                    "gps_distance": activity["gps_distance"],
                    "route_status": activity["route_status"],
                }
            )
    if len({a["run_id"] for a in activities}) != len(activities):
        raise ValueError("Duplicate activity IDs require review")
    if require_existing:
        validate_existing_activities(previous, activities, excluded)
    activities.sort(key=lambda a: a["start_date_local"])
    output_file.write_text(
        json.dumps(activities, ensure_ascii=False, separators=(",", ":"))
    )
    output_file.with_suffix(".audit.json").write_text(json.dumps(audit, indent=2))
    print(
        json.dumps(
            {
                "activities": len(activities),
                "excluded_garmin_ids": excluded_ids,
                "sports": dict(Counter(a["type"] for a in activities)),
                "running_distance_km": round(
                    sum(a["distance"] for a in activities if a["type"] in RUNNING_TYPES)
                    / 1000,
                    2,
                ),
                "running_gps": dict(Counter(a["route_status"] for a in audit)),
                "old_activity_ids_not_matched": len(
                    set(previous_by_id) - {a["run_id"] for a in activities}
                ),
            },
            indent=2,
        )
    )


def validate_existing_activities(previous, current, excluded):
    """Fail a scheduled refresh before it silently drops records or complete GPS."""
    current_by_id = {a["run_id"]: a for a in current}
    for old in previous:
        identifiers = {
            str(old["run_id"]),
            str(old["run_id"] // 1000),
            str(old.get("garmin_id", "")),
        }
        if identifiers & excluded:
            continue
        new = current_by_id.get(old["run_id"])
        if new is None:
            raise ValueError(f"Existing activity {old['run_id']} missing from snapshot")
        if (
            old.get("route_status") == "recorded"
            and new.get("route_status") != "recorded"
        ):
            raise ValueError(
                f"Previously complete GPS for {old['run_id']} needs review"
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument(
        "--previous", type=Path, default=Path("src/static/activities.json")
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--recovery", type=Path)
    parser.add_argument("--require-existing", action="store_true")
    args = parser.parse_args()
    rebuild(
        args.snapshot, args.previous, args.output, args.recovery, args.require_existing
    )
