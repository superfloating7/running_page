"""Export faithful, compact routes without changing recorded source GPS."""

import math

import polyline
from gpxpy.geo import Location, simplify_polyline

from polyline_processor import filter_out


def route_length(points):
    meters = 0.0
    for (lat1, lon1), (lat2, lon2) in zip(points, points[1:]):
        lat1, lat2 = math.radians(lat1), math.radians(lat2)
        hav = (
            math.sin((lat2 - lat1) / 2) ** 2
            + math.cos(lat1)
            * math.cos(lat2)
            * math.sin(math.radians(lon2 - lon1) / 2) ** 2
        )
        meters += 12742000 * math.asin(min(1, math.sqrt(hav)))
    return meters


def route_metadata(encoded, recorded_distance):
    recorded_distance = float(recorded_distance or 0)
    points = polyline.decode(encoded) if encoded else []
    meters = route_length(points)
    # A substantial discrepancy is evidence of partial GPS, not an indoor run.
    partial = meters < recorded_distance * 0.8 and recorded_distance - meters > 500
    return {
        "gps_distance": round(meters, 2),
        "route_status": (
            "missing" if len(points) < 2 else "partial" if partial else "recorded"
        ),
    }


def export_route(encoded, apply_privacy=True):
    # Crop the dense source before simplifying: a straight kilometre must not
    # disappear merely because a 10 m privacy boundary falls between two points.
    visible = filter_out(encoded) if apply_privacy else encoded
    if not visible:
        return ""
    points = [Location(lat, lon) for lat, lon in polyline.decode(visible)]
    simplified = simplify_polyline(points, max_distance=2)
    return polyline.encode([(point.latitude, point.longitude) for point in simplified])
