import { useMemo, useRef, useState } from 'react';
import polyline from '@mapbox/polyline';
import type { Activity } from '@/utils/utils';
import { MAP_TILE_ACCESS_TOKEN } from '@/utils/const';

type Point = [number, number];
const width = 720;
const height = 470;
const routeCache = new Map<string, Point[]>();

export const hasRoute = (run: Activity) =>
  Boolean(run.summary_polyline) &&
  !['indoor', 'treadmill', 'virtualrun', 'virtual_run'].includes(
    run.subtype.toLowerCase()
  ) &&
  !/treadmill/i.test(run.name);

function project([latitude, longitude]: Point): Point {
  const lat = (Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180;
  return [
    (longitude + 180) / 360,
    (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2,
  ];
}

export function routePoints(run: Activity): Point[] {
  const encoded = run.summary_polyline;
  if (!encoded || !hasRoute(run)) return [];
  if (routeCache.has(encoded)) return routeCache.get(encoded)!;
  try {
    const points = polyline
      .decode(encoded)
      .filter(
        ([lat, lon]) =>
          Number.isFinite(lat) &&
          Number.isFinite(lon) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lon) <= 180
      )
      .map(project);
    routeCache.set(encoded, points);
    return points;
  } catch {
    return [];
  }
}

function extent(points: Point[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

export function RouteDrawing({ run }: { run: Activity }) {
  const points = routePoints(run);
  if (points.length < 2)
    return <span className="route-unavailable">No GPS route</span>;
  const { minX, maxX, minY, maxY } = extent(points);
  const scale = Math.min(
    240 / Math.max(maxX - minX, 0.000001),
    130 / Math.max(maxY - minY, 0.000001)
  );
  const path = points
    .map(
      ([x, y]) =>
        `${150 + (x - (minX + maxX) / 2) * scale},${90 + (y - (minY + maxY) / 2) * scale}`
    )
    .join(' ');
  return (
    <svg
      viewBox="0 0 300 180"
      role="img"
      aria-label={`GPS route for ${run.name}`}
    >
      <polyline
        points={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function RouteMap({
  runs,
  onSelect,
}: {
  runs: Activity[];
  onSelect: (_run: Activity) => void;
}) {
  const routes = useMemo(
    () =>
      runs
        .map((run) => ({ run, points: routePoints(run) }))
        .filter((route) => route.points.length > 1),
    [runs]
  );
  const initial = useMemo(() => {
    const points = routes.flatMap((route) => route.points);
    if (!points.length) return { center: project([31.23, 121.47]), zoom: 11 };
    // Reduce in place so long GPS histories do not exceed argument limits.
    const bounds = points.reduce(
      (b, [x, y]) => ({
        minX: Math.min(b.minX, x),
        maxX: Math.max(b.maxX, x),
        minY: Math.min(b.minY, y),
        maxY: Math.max(b.maxY, y),
      }),
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
    );
    const scale = Math.min(
      (width - 120) / Math.max(bounds.maxX - bounds.minX, 0.00001),
      (height - 130) / Math.max(bounds.maxY - bounds.minY, 0.00001)
    );
    return {
      center: [
        (bounds.minX + bounds.maxX) / 2,
        (bounds.minY + bounds.maxY) / 2,
      ] as Point,
      zoom: Math.max(3, Math.min(15, Math.floor(Math.log2(scale / 256)))),
    };
  }, [routes]);
  const [view, setView] = useState(initial);
  const [tilesFailed, setTilesFailed] = useState(false);
  const dragRef = useRef<{
    x: number;
    y: number;
    center: Point;
    moved: boolean;
  } | null>(null);
  const draggedRef = useRef(false);
  const worldSize = 256 * 2 ** view.zoom;
  const left = view.center[0] * worldSize - width / 2;
  const top = view.center[1] * worldSize - height / 2;
  const tiles = [];
  for (
    let x = Math.floor(left / 256);
    x <= Math.floor((left + width) / 256);
    x++
  ) {
    for (
      let y = Math.floor(top / 256);
      y <= Math.floor((top + height) / 256);
      y++
    ) {
      if (y >= 0 && y < 2 ** view.zoom) tiles.push({ x, y });
    }
  }
  return (
    <div className="route-map">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="map-canvas"
        aria-label="Interactive map of recorded running routes. Use arrow keys to pan."
        role="group"
        tabIndex={0}
        onKeyDown={(event) => {
          const offsets: Record<string, Point> = {
            ArrowLeft: [-50, 0],
            ArrowRight: [50, 0],
            ArrowUp: [0, -50],
            ArrowDown: [0, 50],
          };
          const offset = offsets[event.key];
          if (offset) {
            event.preventDefault();
            setView((v) => ({
              ...v,
              center: [
                v.center[0] + offset[0] / worldSize,
                v.center[1] + offset[1] / worldSize,
              ],
            }));
          }
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          draggedRef.current = false;
          dragRef.current = {
            x: event.clientX,
            y: event.clientY,
            center: view.center,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag) return;
          const dx = event.clientX - drag.x,
            dy = event.clientY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 5) {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.moved = true;
            draggedRef.current = true;
            const ratio =
              width / event.currentTarget.getBoundingClientRect().width;
            // Pointer-up/cancel may clear the ref before React applies this update.
            const center: Point = [
              drag.center[0] - (dx * ratio) / worldSize,
              drag.center[1] - (dy * ratio) / worldSize,
            ];
            setView((v) => ({
              ...v,
              center,
            }));
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
        }}
      >
        <rect width={width} height={height} fill="#171717" />
        {tiles.map(({ x, y }) => (
          <foreignObject
            key={`${view.zoom}/${x}/${y}`}
            x={x * 256 - left}
            y={y * 256 - top}
            width="256"
            height="256"
            pointerEvents="none"
          >
            <img
              className="map-tile"
              alt=""
              width="256"
              height="256"
              draggable={false}
              src={`https://api.maptiler.com/maps/basic-v2-dark/256/${view.zoom}/${((x % 2 ** view.zoom) + 2 ** view.zoom) % 2 ** view.zoom}/${y}.png?key=${MAP_TILE_ACCESS_TOKEN}`}
              onError={(event) => {
                event.currentTarget.style.display = 'none';
                setTilesFailed(true);
              }}
            />
          </foreignObject>
        ))}
        {routes.map(({ run, points }) => (
          <polyline
            key={run.run_id}
            points={points
              .map(
                ([x, y]) =>
                  `${(x * worldSize - left).toFixed(1)},${(y * worldSize - top).toFixed(1)}`
              )
              .join(' ')}
            fill="none"
            stroke="#3d63ff"
            strokeOpacity={routes.length > 25 ? 0.46 : 0.85}
            strokeWidth={routes.length > 1 ? 2.4 : 3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="map-route"
            onClick={() => {
              if (!draggedRef.current) onSelect(run);
            }}
          >
            <title>
              {run.name} · {(run.distance / 1000).toFixed(2)} km ·{' '}
              {run.start_date_local.slice(0, 10)}
            </title>
          </polyline>
        ))}
      </svg>
      <div className="map-controls">
        <button
          type="button"
          aria-label="Zoom in"
          disabled={view.zoom >= 17}
          onClick={() => setView((v) => ({ ...v, zoom: v.zoom + 1 }))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          disabled={view.zoom <= 3}
          onClick={() => setView((v) => ({ ...v, zoom: v.zoom - 1 }))}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset map view"
          onClick={() => setView(initial)}
        >
          ⌖
        </button>
      </div>
      <div className="map-caption">
        <span className="live-dot" /> {routes.length} recorded routes{' '}
        {tilesFailed && <span>· Basemap unavailable</span>}
      </div>
      <div className="map-attribution">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap
        </a>{' '}
        ·{' '}
        <a
          href="https://www.maptiler.com/copyright/"
          target="_blank"
          rel="noreferrer"
        >
          © MapTiler
        </a>
      </div>
    </div>
  );
}
