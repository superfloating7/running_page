"""Classify sports consistently during import and historical data export."""

import re

RUNNING_TYPES = {
    "Run",
    "track_running",
    "trail_running",
    "treadmill_running",
    "VirtualRun",
}
ALIASES = {
    "run": "Run",
    "running": "Run",
    "track_running": "track_running",
    "trail_running": "trail_running",
    "trailrun": "trail_running",
    "treadmill_running": "treadmill_running",
    "virtualrun": "VirtualRun",
    "virtual_run": "VirtualRun",
    "tennis": "Tennis",
    "tennis_v2": "Tennis",
    "badminton": "Badminton",
    "indoor_cycling": "cycling",
}


def classify_activity(activity_type, name="", subtype="", source_type=None):
    """Garmin's source type takes precedence. Names repair legacy generic imports."""
    source = (source_type or "").strip().lower()
    if source and source not in {"other", "generic", "all"}:
        if source in {"racket", "racket_sport"} and (subtype or "").lower() in {
            "tennis",
            "tennis_v2",
        }:
            return "Tennis"
        return ALIASES.get(source, source)
    kind = (activity_type or "").strip().lower()
    label = (name or "").strip()
    if kind in {"", "run", "running", "other", "generic"}:
        if re.search(r"(?:^|\s)tennis$|网球(?:训练)?$", label, re.IGNORECASE):
            return "Tennis"
        if re.search(r"(?:^|\s)badminton$|羽毛球$", label, re.IGNORECASE):
            return "Badminton"
        if label.lower() == "indoor cycling":
            return "cycling"
    if not kind or kind in {"other", "generic"}:
        if re.search(r"\b(?:run|running)\b|跑步|越野跑", label, re.IGNORECASE):
            return "Run"
        return "Other"
    return ALIASES.get(kind, activity_type)
