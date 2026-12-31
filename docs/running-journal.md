# Hannah’s running journal

The redesigned site uses black, off-white, and a vivid red accent, with oversized typography, a two-column year/distance cover, square edges, generous spacing, and minimal copy. A light, grayscale running heatmap contrasts with the dark page. Annual statistics, the interactive route map, distance charts, downloadable route poster, searchable running journal, and separate tennis journal remain available. The homepage defaults to the latest year with recorded runs. `/summary` opens the same journal with all years selected. Existing `#run_<id>` links open the corresponding activity.

Use Node.js 22 and the existing pnpm setup.

```sh
pnpm install
pnpm dev
pnpm test
pnpm typecheck
PATH_PREFIX=/running_page/ pnpm build
pnpm exec vite preview --host 127.0.0.1 --port 4173
```

The production preview is available at `http://127.0.0.1:4173/running_page/`. Publish GitHub Pages builds for the repository subdirectory and checks statistics and TypeScript before deploying. The user authorized publication of this version on December 31, 2026.

## Daily updates and deployment

Run Data Sync is scheduled at 00:00 UTC (08:00 Asia/Shanghai) daily; GitHub may queue scheduled runs later. It can also be started manually. The existing Garmin Actions secret is supplied through the environment to download activity summaries and GPX, recovering original FIT when Garmin reports GPS but its GPX is empty. A full reconstruction preserves saved activity IDs, separates running from tennis, and applies the existing geographic privacy settings. Scheduled updates fail before replacing the dataset if previous records or complete GPS unexpectedly disappear. A failed sync leaves the published site intact.

Only the validated activity JSON is committed by the Garmin job; temporary raw snapshots are not committed. The reusable Pages workflow then installs locked dependencies, tests statistics, checks TypeScript, builds with the repository URL prefix, uploads the site artifact, and deploys it. Live heatmaps and route posters are generated from the activity JSON, so they refresh with it without relying on the legacy SQLite database or static SVG scripts. The legacy static grid asset is a dated export; the website's downloadable atlas always uses the latest selected activities.

Checkout v6, setup-python v6, setup-node v6, cache v5, upload-pages-artifact v5, deploy-pages v5, and pnpm/action-setup v5 use Node.js 24 action runtimes (including the nested artifact upload). The Pages build uses Node.js 24. Historical run annotations remain visible on their original runs; the updated versions apply to new runs.

## Data and calculations

- The activity JSON remains the single source for frontend statistics, charts, calendar cells, routes, and posters.
- On December 31, 2026, all 762 Garmin activities were freshly downloaded as summaries and GPX through a download-only GitHub Actions task. The user subsequently requested restoration of the January 30, 2025 Nanjing run (6.3348 km), which had been explicitly excluded. All 762 downloaded activities are now represented, with every recorded distance checked against Garmin; all 470 previously displayed activity IDs remain available. No website deployment was performed.
- Garmin's source sport takes precedence over activity names. Its type and name are preserved in GPX extensions, read even without GPS points, stored in SQLite, and exported as canonical sport plus `source_type`. Running types include road, track, trail, treadmill, and virtual sessions. Unknown sports do not default to running.
- Legacy generic records named Tennis, Badminton, or Indoor Cycling are reclassified before running-only export. The fresh dataset contains 408 runs (3,678.1 km) and 103 separately classified tennis sessions, including eight formerly missing treadmill runs and 41 formerly missing tennis sessions. Zero-distance tennis survives import and general export. Tennis contributes to none of the running distance, pace, heatmap, streak, route map, or poster calculations.
- Tennis shows sessions, recorded hours, active days, and session details. New exports retain elapsed time, preferred for tennis duration; older records fall back to their saved moving time. The existing SQLite schema is migrated without losing rows.
- Average pace uses total moving time divided by the corresponding distance. Heart rate is weighted by moving time. Running streaks use unique consecutive local activity dates.
- Indoor sessions contribute to distance and time. They do not appear as geographic routes. Fresh Garmin sport metadata replaces legacy indoor markers where the source has real outdoor GPS. The poster now contains 308 complete running routes across all years, including 135 in 2026. One running activity has genuinely partial source GPS and is labelled in its detail instead of being included in the poster.
- The map uses the existing public MapTiler access token from `src/utils/const.ts`. GPS lines render independently of map tiles. Tile failures show a short notice while the routes remain available.

## Route poster

The poster uses real outdoor running GPS routes ordered chronologically from oldest to newest, left to right and then row by row, with each route scaled independently while preserving its projected aspect ratio. Individual routes have no date labels. The black/white/gray/cobalt theme uses a near-black background, off-white text and uniform cobalt routes by default; optional distance shading uses four blue levels with a distance legend without changing the order. Routes occupy 72% of their cells, with 3-unit strokes for yearly posters and 2.3-unit strokes for denser grids. The poster title is ROUTE ATLAS and the name is lowercase hannah throughout the site and exports; motivational copy is removed. It follows the selected year or all-time view; its year selector also updates the cover, overview, and tennis journal. Indoor, missing-GPS, and substantially incomplete GPS activities remain in running totals but are excluded from the poster. This information is available in an expandable caption.

SVG download is self-contained and scalable. PNG download is 2400 × 3200 pixels. Both are generated locally in the browser without map tiles, third-party export services, or uploads.

There is no 3 km cutoff: all nine shorter runs (16.31031 km combined) appear in both the atlas and running totals. The legacy workflow's grid minimum, heatmap minimums, and the SVG command's default minimum are now zero. The tracked static grid asset has also been refreshed from the current all-time atlas. The remaining legacy exclusion does not match any record in this Garmin snapshot.

## Route export repair

GPX imports retain dense source points. Export applies geographic privacy first and then simplifies with a 2 m tolerance. Simplifying before trimming can remove an entire straight segment when a small privacy boundary falls between two sparse points. Regression tests verify that repeated export retains the source and a 10 m boundary does not remove a straight kilometre. A route with GPS length below 80% of the recorded distance and a shortfall greater than 500 m is marked partial; its activity detail explains the limitation.

The garmin_snapshot.py script performs read-only downloads of activity summaries and GPX into an isolated snapshot directory. It takes authentication from an environment variable and never exports tokens. The rebuild_garmin_snapshot.py script rebuilds a separate preview JSON from that snapshot, preserving saved activity IDs and locations where available, while taking sport, metrics, and GPS from Garmin. It refuses snapshots with failed downloads or duplicate IDs. Apply the existing workflow's geographic privacy settings when rebuilding.

When Garmin reports GPS but exports an empty GPX, the snapshot script also downloads the original FIT, and reconstruction uses its GPS points. This recovered the November 10, 2024 New Territories trail run and April 20, 2025 Pudong run without changing activity IDs or statistics. Reconstruction fails if a reported route cannot be recovered instead of silently omitting it. The July 21, 2024 outdoor run has no GPS even in its original FIT; the November 8, 2025 route is partial in both sources.

The previous zero-distance privacy filter removed endpoints, and `Generator.load()` persisted those shortened routes on every export. Zero-distance filtering now preserves the original polyline. Export-time privacy filtering operates on the exported dictionary and leaves stored GPS unchanged. Enabled privacy settings continue to apply to exported routes.

GPS-less imports preserve previously stored routes. Before exporting, the Garmin sync path can recover known outdoor routes from the previous JSON export. Indoor activities keep their metrics without generating routes from other activities. Existing synthetic indoor routes are cleared during export.

With the Python project dependencies installed, run the route, privacy, and sport-classification checks using the project environment. The sport tests include a mocked Garmin summary → GPS-less GPX → import → SQLite → JSON chain, legacy sport correction, running-only exports, and schema migration. These tests use temporary SQLite databases and do not connect to Garmin.

```sh
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
```

Browser verification covered widths of 320, 390, 768, and 1440 pixels, year and month filters, calendar selections, search and empty results, pagination, route details, keyboard dismissal, saved activity links, map controls, the summary route, and the not-found page. The dark redesign adds verified tennis-only heatmap dates, separate tennis dialogs, poster year filtering, real SVG/PNG downloads, and empty/missing-GPS poster states. A browser fixture confirms even a tennis record with 50 km and GPS cannot inflate running totals or enter the running poster.
