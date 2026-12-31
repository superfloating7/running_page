import { useMemo, useRef, useState } from 'react';
import type { Activity } from '@/utils/utils';
import { isRun, number, summarize } from '@/utils/runningStats';
import { routePoints } from './RouteMap';
import Arrow from './Arrow';

const distanceBands = [
  { ceiling: 5000, color: '#707070', label: '< 5 km' },
  { ceiling: 10000, color: '#a0a0a0', label: '5–10 km' },
  { ceiling: 21097.5, color: '#cccccc', label: '10–21.1 km' },
  { ceiling: Infinity, color: '#ffffff', label: '≥ 21.1 km' },
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function RoutePoster({
  runs,
  year,
  years,
  onYearChange,
}: {
  runs: Activity[];
  year: string;
  years: string[];
  onYearChange: (_year: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [colorByDistance, setColorByDistance] = useState(false);
  const running = useMemo(() => runs.filter(isRun), [runs]);
  const stats = useMemo(() => summarize(running), [running]);
  const routes = useMemo(
    () =>
      [...running]
        .sort(
          (a, b) =>
            a.start_date_local.localeCompare(b.start_date_local) ||
            a.run_id - b.run_id
        )
        .map((run) => ({ run, points: routePoints(run) }))
        .filter(
          ({ run, points }) =>
            points.length > 1 && run.route_status !== 'partial'
        ),
    [running]
  );
  const columns = Math.max(4, Math.ceil(Math.sqrt(routes.length * 0.9)));
  const rows = Math.max(1, Math.ceil(routes.length / columns));
  const cellWidth = 1056 / columns;
  const cellHeight = Math.min(220, 1040 / rows);
  const gridTop = 350 + (1040 - rows * cellHeight) / 2;
  const drawings = useMemo(
    () =>
      routes.map(({ run, points }, index) => {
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
          (cellWidth * 0.72) / Math.max(bounds.maxX - bounds.minX, 1e-8),
          (cellHeight * 0.72) / Math.max(bounds.maxY - bounds.minY, 1e-8)
        );
        const x = 72 + (index % columns) * cellWidth;
        const y = gridTop + Math.floor(index / columns) * cellHeight;
        return {
          run,
          path: points
            .map(
              ([px, py]) =>
                `${(x + cellWidth / 2 + (px - (bounds.minX + bounds.maxX) / 2) * scale).toFixed(2)},${(y + cellHeight * 0.5 + (py - (bounds.minY + bounds.maxY) / 2) * scale).toFixed(2)}`
            )
            .join(' '),
        };
      }),
    [routes, columns, cellWidth, cellHeight, gridTop]
  );

  async function exportPoster(format: 'svg' | 'png') {
    if (!svgRef.current) return;
    setExporting(true);
    setError('');
    let imageUrl: string | undefined;
    try {
      const svg = new XMLSerializer().serializeToString(svgRef.current);
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const filename = `hannah-running-routes-${year.toLowerCase().replaceAll(' ', '-')}`;
      if (format === 'svg') {
        downloadBlob(blob, `${filename}.svg`);
      } else {
        imageUrl = URL.createObjectURL(blob);
        const image = new Image();
        image.src = imageUrl;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 2400;
        canvas.height = 3200;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (result) =>
              result ? resolve(result) : reject(new Error('Export failed')),
            'image/png'
          )
        );
        downloadBlob(png, `${filename}.png`);
      }
    } catch {
      setError('下载未完成，请重试或选择 SVG 格式。');
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      setExporting(false);
    }
  }

  return (
    <section
      id="poster"
      className="poster-section"
      aria-labelledby="poster-title"
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">02 / ROUTE ATLAS</span>
          <h2 id="poster-title">Route atlas</h2>
        </div>
        <div className="poster-actions">
          <label>
            <span className="sr-only">Poster year</span>
            <select
              value={year}
              onChange={(event) => onYearChange(event.target.value)}
            >
              {[...years, 'All time'].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary-button"
            type="button"
            disabled={exporting || !routes.length}
            onClick={() => exportPoster('svg')}
          >
            SVG ↓
          </button>
          <button
            className="primary-button"
            type="button"
            disabled={exporting || !routes.length}
            onClick={() => exportPoster('png')}
          >
            {exporting ? 'Preparing…' : 'PNG ↓'}
          </button>
        </div>
      </div>
      <div className="poster-toolbar">
        <details className="poster-caption">
          <summary>
            {routes.length} 条轨迹 · 从早到晚 <Arrow direction="up-right" />
          </summary>
          <p>
            从左到右逐行排列，每条轨迹独立缩放。{running.length - routes.length}{' '}
            次室内、无 GPS 或 GPS 不完整的跑步仅计入统计。
          </p>
        </details>
        <label className="poster-color-option">
          <input
            type="checkbox"
            checked={colorByDistance}
            onChange={(event) => setColorByDistance(event.target.checked)}
          />
          按距离区分深浅
        </label>
      </div>
      {error && (
        <p role="alert" className="poster-error">
          {error}
        </p>
      )}
      {routes.length ? (
        <div className="poster-frame">
          <svg
            ref={svgRef}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 1200 1600"
            width="1200"
            height="1600"
            role="img"
            aria-labelledby="route-poster-label"
            fontFamily="Arial, Helvetica, sans-serif"
          >
            <title id="route-poster-label">{`Hannah’s ${year} running route poster: ${routes.length} GPS routes from ${stats.count} runs`}</title>
            <rect width="1200" height="1600" fill="#070707" />
            <text x="72" y="90" fill="#f3f2ef" fontSize="16" letterSpacing="4">
              HANNAH / RUNNING
            </text>
            <text
              x="1128"
              y="90"
              textAnchor="end"
              fill="#999999"
              fontSize="16"
              letterSpacing="2"
            >
              {year.toUpperCase()}
            </text>
            <text
              x="65"
              y="224"
              fill="#f3f2ef"
              fontSize="132"
              fontWeight="700"
              letterSpacing="-8"
            >
              ROUTE ATLAS<tspan fill="#ff3152">.</tspan>
            </text>
            <g fill="#f3f2ef" fontSize="28">
              <text x="72" y="285">
                {number(stats.meters / 1000, 1)}
                <tspan fill="#999999" fontSize="14">
                  {' '}
                  KM RUNNING
                </tspan>
              </text>
              <text x="470" y="285">
                {stats.count}
                <tspan fill="#999999" fontSize="14">
                  {' '}
                  RUNS
                </tspan>
              </text>
              <text x="760" y="285">
                {routes.length}
                <tspan fill="#999999" fontSize="14">
                  {' '}
                  GPS ROUTES
                </tspan>
              </text>
            </g>
            <path d="M72 315H1128" stroke="#383838" />
            {drawings.map(({ run, path }) => (
              <g key={run.run_id} data-run-id={run.run_id}>
                <title>{`${run.name} · ${number(run.distance / 1000, 2)} km`}</title>
                <polyline
                  points={path}
                  fill="none"
                  stroke={
                    colorByDistance
                      ? distanceBands.find(
                          (band) => run.distance < band.ceiling
                        )!.color
                      : '#f3f2ef'
                  }
                  strokeWidth={columns > 12 ? 1.4 : 1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}
            <path d="M72 1430H1128" stroke="#383838" />
            <text
              x="72"
              y="1490"
              fill="#f3f2ef"
              fontSize="44"
              fontWeight="700"
              letterSpacing="-2"
            >
              HANNAH
            </text>
            <text
              x="1128"
              y="1490"
              textAnchor="end"
              fill="#999999"
              fontSize="16"
              letterSpacing="1"
            >
              {year.toUpperCase()} / {routes.length} ROUTES
            </text>
            {colorByDistance ? (
              <g aria-label="Color legend by running distance">
                {distanceBands.map((band, index) => (
                  <g key={band.label}>
                    <circle
                      cx={78 + index * 240}
                      cy="1516"
                      r="5"
                      fill={band.color}
                    />
                    <text
                      x={94 + index * 240}
                      y="1521"
                      fill="#999999"
                      fontSize="14"
                    >
                      {band.label}
                    </text>
                  </g>
                ))}
              </g>
            ) : (
              <text x="72" y="1520" fill="#999999" fontSize="13">
                Oldest → newest · Individually scaled
              </text>
            )}
          </svg>
        </div>
      ) : (
        <div className="empty-runs">这一年还没有可绘制的跑步 GPS 轨迹。</div>
      )}
    </section>
  );
}
