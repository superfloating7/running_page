"""Keep exported routes faithful to recorded GPS data."""

INDOOR_SUBTYPES = {"indoor", "treadmill", "virtualrun", "virtual_run", "indoor_cycling"}


def is_indoor(activity):
    subtype = (activity.get("subtype") or "").lower()
    name = (activity.get("name") or "").lower()
    return subtype in INDOOR_SUBTYPES or "treadmill" in name or name == "indoor cycling"


def recorded_route_to_restore(previous, current):
    """Recover a saved outdoor route after a GPS-less import or legacy synthesis.

    An explicitly named treadmill session cannot become an outdoor route.
    A newly recorded outdoor route takes precedence over the saved version.
    """
    if not previous.get("summary_polyline") or is_indoor(previous):
        return None
    current_subtype = (current.get("subtype") or "").lower()
    if current_subtype in INDOOR_SUBTYPES - {"indoor"} or is_indoor(
        {**current, "subtype": ""}
    ):
        return None
    if not current.get("summary_polyline") or current.get("subtype") == "indoor":
        return {
            "summary_polyline": previous["summary_polyline"],
            "subtype": previous.get("subtype") or "",
            "location_country": previous.get("location_country"),
        }
    return None


def normalize_indoor_routes(activities):
    """Indoor records keep their metrics, with no invented geographic route.

    Missing GPS alone does not identify an activity as indoor.
    """
    normalized = []
    for activity in activities:
        record = dict(activity)
        if is_indoor(record):
            record["subtype"] = "indoor"
            record["summary_polyline"] = ""
            if "route_status" in record:
                record["route_status"] = "missing"
                record["gps_distance"] = 0
        normalized.append(record)
    return normalized
