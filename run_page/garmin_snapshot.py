"""Download a fresh Garmin snapshot without updating Garmin, Git, or the site."""

import asyncio
import json
import os
import xml.etree.ElementTree as ET
from pathlib import Path

os.environ["GARTH_TELEMETRY_ENABLED"] = "false"

import garth
import httpx


async def snapshot(output):
    output.mkdir(parents=True, exist_ok=True)
    (output / "gpx").mkdir(exist_ok=True)
    (output / "summaries").mkdir(exist_ok=True)
    originals = os.environ.get("GARMIN_DOWNLOAD_ORIGINALS") == "true"
    if originals:
        (output / "original").mkdir(exist_ok=True)
        (output / "tcx").mkdir(exist_ok=True)
        (output / "details").mkdir(exist_ok=True)
    domain = os.environ.get("GARMIN_DOMAIN", "garmin.com")
    garth.configure(domain=domain)
    garth.client.loads(os.environ["GARMIN_SECRET_STRING"])
    if garth.client.oauth2_token.expired:
        garth.client.refresh_oauth2()
    headers = {
        "Authorization": str(garth.client.oauth2_token),
        "User-Agent": "GCM-iOS-5.7.2.1",
    }
    base = f"https://connectapi.{domain}"
    excluded = set(os.environ.get("EXCLUDE_ACTIVITY_IDS", "").split(","))
    async with httpx.AsyncClient(
        headers=headers, timeout=120, follow_redirects=True
    ) as client:

        async def get(path):
            for attempt in range(5):
                response = await client.get(base + path)
                if response.status_code in (429, 500, 502, 503, 504):
                    await asyncio.sleep(min(60, 5 * 2**attempt))
                    continue
                response.raise_for_status()
                return response
            raise RuntimeError(f"Download failed after retries: {path}")

        selected_ids = [
            value.strip()
            for value in os.environ.get("GARMIN_ACTIVITY_IDS", "").split(",")
            if value.strip()
        ]
        activities = [{"activityId": int(value)} for value in selected_ids]
        for start in ([] if selected_ids else range(0, 100000, 100)):
            batch = (
                await get(
                    f"/activitylist-service/activities/search/activities?start={start}&limit=100"
                )
            ).json()
            if not isinstance(batch, list):
                raise RuntimeError("Unexpected Garmin activity response")
            if not batch:
                break
            activities.extend(a for a in batch if str(a["activityId"]) not in excluded)
        (output / "activities.json").write_text(json.dumps(activities))
        print(
            f"Found {len(activities)} activities; downloading fresh summaries and GPX.",
            flush=True,
        )
        semaphore = asyncio.Semaphore(3)
        failures = []
        completed = 0

        async def download(activity):
            nonlocal completed
            identifier = str(activity["activityId"])
            async with semaphore:
                try:
                    summary = (
                        await get(f"/activity-service/activity/{identifier}")
                    ).json()
                    (output / "summaries" / f"{identifier}.json").write_text(
                        json.dumps(summary)
                    )
                    response = await get(
                        f"/download-service/export/gpx/activity/{identifier}"
                    )
                    if response.status_code == 204 or not response.content:
                        # Indoor/stationary sessions still have their complete summary.
                        (output / "gpx" / f"{identifier}.gpx").write_text("")
                    else:
                        (output / "gpx" / f"{identifier}.gpx").write_bytes(
                            response.content
                        )
                    needs_original = bool(
                        summary.get("metadataDTO", {}).get("hasPolyline")
                    ) and (
                        not response.content
                        or len(ET.fromstring(response.content).findall(".//{*}trkpt"))
                        < 2
                    )
                    if originals or needs_original:
                        (output / "original").mkdir(exist_ok=True)
                        endpoints = [
                            (
                                "original",
                                "zip",
                                f"/download-service/files/activity/{identifier}",
                            ),
                        ]
                        if originals:
                            endpoints.extend(
                                [
                                    (
                                        "tcx",
                                        "tcx",
                                        f"/download-service/export/tcx/activity/{identifier}",
                                    ),
                                    (
                                        "details",
                                        "json",
                                        f"/activity-service/activity/{identifier}/details?maxchart=20000&maxpoly=20000",
                                    ),
                                ]
                            )
                        for directory, suffix, endpoint in endpoints:
                            response = await get(endpoint)
                            (output / directory / f"{identifier}.{suffix}").write_bytes(
                                response.content
                            )
                except Exception as error:
                    status = (
                        error.response.status_code
                        if isinstance(error, httpx.HTTPStatusError)
                        else type(error).__name__
                    )
                    failures.append({"activity_id": identifier, "error": str(status)})
                    print(f"Activity {identifier}: {status}", flush=True)
                completed += 1
                if completed % 25 == 0 or completed == len(activities):
                    print(
                        f"Downloaded {completed}/{len(activities)}; failures: {len(failures)}",
                        flush=True,
                    )
                await asyncio.sleep(0.15)

        await asyncio.gather(*(download(activity) for activity in activities))
        (output / "download-report.json").write_text(
            json.dumps({"activities": len(activities), "failures": failures}, indent=2)
        )
        if failures:
            raise RuntimeError(f"{len(failures)} downloads require review")


if __name__ == "__main__":
    asyncio.run(
        snapshot(Path(os.environ.get("GARMIN_SNAPSHOT_DIR", "garmin-snapshot")))
    )
