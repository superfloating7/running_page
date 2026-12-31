import { useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import useActivities from '@/hooks/useActivities';
import { locationForRun, type Activity } from '@/utils/utils';
import {
  dateKey,
  duration,
  formatDate,
  isRun,
  monthlyDistances,
  months,
  number,
  pace,
  secondsForRun,
  summarize,
} from '@/utils/runningStats';
import RouteMap, {
  hasRoute,
  RouteDrawing,
} from '@/components/RunningJournal/RouteMap';
import { DistanceChart, RunCalendar } from '@/components/RunningJournal/Charts';
import RunDetail from '@/components/RunningJournal/RunDetail';
import TennisJournal from '@/components/RunningJournal/TennisJournal';
import RoutePoster from '@/components/RunningJournal/RoutePoster';

const cityFor = (run: Activity) => {
  const location = locationForRun(run);
  // The legacy location helper uses districts for municipality cities.
  if (
    /^(上海市|北京市|天津市|重庆市|香港特别行政区|澳门特别行政区)$/.test(
      location.province
    )
  )
    return location.province;
  return (
    location.city ||
    run.name.replace(/(?:Trail |Track )?Running$/i, '').trim() ||
    'Other places'
  );
};
const cityNames: Record<string, string> = {
  上海市: 'Shanghai',
  北京市: 'Beijing',
  苏州市: 'Suzhou',
  杭州市: 'Hangzhou',
  南京市: 'Nanjing',
  无锡市: 'Wuxi',
  深圳市: 'Shenzhen',
  成都市: 'Chengdu',
  厦门市: 'Xiamen',
};
const cityName = (city: string) => cityNames[city] || city;
const readRunId = () =>
  Number(window.location.hash.match(/^#run_(\d+)$/)?.[1]) || null;

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d={diagonal ? 'M6 18 18 6M6 6h12v12' : 'M4 12h16m-6-6 6 6-6 6'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function RunningJournal({
  allTime = false,
}: {
  allTime?: boolean;
}) {
  const { activities } = useActivities();
  const allRuns = useMemo(
    () =>
      activities
        .filter(isRun)
        .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local)),
    [activities]
  );
  const years = useMemo(
    () =>
      [...new Set(allRuns.map((run) => run.start_date_local.slice(0, 4)))]
        .sort()
        .reverse(),
    [allRuns]
  );
  const [currentYear] = useState(() => String(new Date().getFullYear()));
  const latestYear = years[0] || currentYear;
  const [year, setYear] = useState(allTime ? 'All time' : latestYear);
  const [month, setMonth] = useState<number | null>(null);
  const [day, setDay] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(8);
  const [city, setCity] = useState('');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(readRunId);
  const runs = useMemo(
    () =>
      year === 'All time'
        ? allRuns
        : allRuns.filter((run) => run.start_date_local.startsWith(year)),
    [allRuns, year]
  );
  const stats = useMemo(() => summarize(runs), [runs]);
  const cities = useMemo(() => {
    const groups = new Map<string, Activity[]>();
    runs.filter(hasRoute).forEach((run) => {
      const city = cityFor(run);
      groups.set(city, [...(groups.get(city) || []), run]);
    });
    return [...groups].sort((a, b) => b[1].length - a[1].length);
  }, [runs]);
  const activeCity = cities.find(([name]) => name === city) || cities[0];
  const mapRuns = activeCity?.[1] || [];
  const longest = runs.reduce<Activity | null>(
    (best, run) => (!best || run.distance > best.distance ? run : best),
    null
  );
  const calendarYear = year === 'All time' ? latestYear : year;
  const calendarRuns = runs.filter((run) =>
    run.start_date_local.startsWith(calendarYear)
  );
  const chartLabels = year === 'All time' ? [...years].reverse() : months;
  const chartValues =
    year === 'All time'
      ? chartLabels.map(
          (y) =>
            summarize(
              allRuns.filter((run) => run.start_date_local.startsWith(y))
            ).meters / 1000
        )
      : monthlyDistances(runs);
  const filteredRuns = useMemo(
    () =>
      runs.filter(
        (run) =>
          (month === null ||
            Number(run.start_date_local.slice(5, 7)) - 1 === month) &&
          (!day || dateKey(run) === day) &&
          (!query ||
            `${run.name} ${run.location_country || ''} ${cityName(cityFor(run))} ${dateKey(run)}`
              .toLowerCase()
              .includes(query.toLowerCase()))
      ),
    [runs, month, day, query]
  );
  const selectedRun = activities.find((run) => run.run_id === selectedRunId);
  const earliest = allRuns[allRuns.length - 1];
  const latestRecord = activities.reduce(
    (date, activity) =>
      activity.start_date_local > date ? activity.start_date_local : date,
    ''
  );
  const featured = useMemo(() => {
    const withRoutes = runs.filter(hasRoute);
    const picks = new Map<number, { run: Activity; label: string }>();
    if (longest && hasRoute(longest))
      picks.set(longest.run_id, { run: longest, label: 'LONGEST' });
    if (withRoutes[0] && !picks.has(withRoutes[0].run_id))
      picks.set(withRoutes[0].run_id, {
        run: withRoutes[0],
        label: 'LATEST',
      });
    const otherCity = withRoutes.find(
      (run) => cityFor(run) !== cityFor(withRoutes[0]) && !picks.has(run.run_id)
    );
    if (otherCity)
      picks.set(otherCity.run_id, {
        run: otherCity,
        label: 'ELSEWHERE',
      });
    for (const run of withRoutes) {
      if (picks.size >= 3) break;
      if (!picks.has(run.run_id))
        picks.set(run.run_id, { run, label: 'RUNNING' });
    }
    return [...picks.values()];
  }, [runs, longest]);

  useEffect(() => {
    const onHashChange = () => setSelectedRunId(readRunId());
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onHashChange);
    };
  }, []);
  function openRun(run: Activity) {
    window.history.pushState(null, '', `#run_${run.run_id}`);
    setSelectedRunId(run.run_id);
  }
  function closeRun() {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    );
    setSelectedRunId(null);
  }
  function changeYear(value: string) {
    setYear(value);
    setMonth(null);
    setDay('');
    setLimit(8);
    setCity('');
  }
  function showJournal() {
    document
      .getElementById('journal')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function clearFilters() {
    setMonth(null);
    setDay('');
    setQuery('');
    setLimit(8);
  }

  return (
    <div className="journal-app" id="top">
      <Helmet>
        <html lang="en" />
        <title>Hannah — Running Archive</title>
        <meta
          name="description"
          content="Hannah’s running archive. Routes, distance, and training records."
        />
        <meta name="theme-color" content="#111111" />
      </Helmet>
      <a className="skip-link" href="#overview">
        Skip to running overview
      </a>
      <header className="site-header">
        <a
          className="wordmark"
          href={import.meta.env.BASE_URL}
          aria-label="Hannah runs home"
        >
          <span className="wordmark-monogram">h.</span>
          <span className="wordmark-name">
            HANNAH YAN
            <br />
            RUNNING ARCHIVE
          </span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#heatmap">Heatmap</a>
          <a href="#poster">Atlas</a>
          <a href="#routes">Routes</a>
          <a href="#journal">Runs</a>
          <a href="#tennis">Tennis</a>
        </nav>
        <a
          className="profile-link"
          href="https://www.instagram.com/lqyann/"
          target="_blank"
          rel="noreferrer"
        >
          <span>Instagram</span>
          <Arrow diagonal />
        </a>
      </header>
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-index">
            <span>
              PERSONAL ARCHIVE /{' '}
              {earliest?.start_date_local.slice(0, 4) || currentYear}—
              {latestYear}
            </span>
            <span>RUNNING · TENNIS</span>
          </div>
          <h1 id="hero-title">
            RUNNING<span className="hero-period">.</span>
          </h1>
          <div className="hero-spread">
            <div
              className="hero-year"
              aria-label={year === 'All time' ? 'All years' : year}
            >
              <span className="hero-panel-label">
                {year === 'All time' ? 'ALL YEARS' : 'YEAR'}
              </span>
              <strong>
                {year === 'All time' ? (
                  <>
                    {earliest?.start_date_local.slice(2, 4)}
                    <br />
                    {latestYear.slice(2)}
                  </>
                ) : (
                  <>
                    {year.slice(0, 2)}
                    <br />
                    {year.slice(2)}
                  </>
                )}
              </strong>
              <a href="#heatmap" aria-label="View running heatmap">
                ↘
              </a>
            </div>
            <div className="hero-distance">
              <div className="hero-distance-top">
                <span>RUNNING DISTANCE</span>
                <span>{year === 'All time' ? 'ALL TIME' : year}</span>
              </div>
              <div className="hero-distance-value">
                <strong>{number(stats.meters / 1000, 1)}</strong>
                <span>KM</span>
              </div>
              <div className="hero-distance-bottom">
                <span>
                  {number(stats.count)} RUNS
                  <br />
                  {stats.days} ACTIVE DAYS
                </span>
                <a href="#poster">
                  ROUTE ATLAS <Arrow diagonal />
                </a>
              </div>
            </div>
          </div>
        </section>
        <section
          id="overview"
          className="overview-section"
          aria-labelledby="overview-title"
        >
          <div className="section-heading">
            <div>
              <span className="eyebrow">01 / OVERVIEW</span>
              <h2 id="overview-title">
                {year === 'All time' ? 'All time' : year}
                <span className="heading-dot">.</span>
              </h2>
            </div>
            <div
              className="year-switch"
              role="group"
              aria-label="Filter by year"
            >
              {[...years, 'All time'].map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={year === value}
                  className={year === value ? 'active' : ''}
                  onClick={() => changeYear(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <dl className="stats-row">
            <div className="stat-main">
              <dt>Total distance</dt>
              <dd>
                {number(stats.meters / 1000, 1)}
                <small>km</small>
              </dd>
            </div>
            <div>
              <dt>Total runs</dt>
              <dd>
                {number(stats.count)}
                <small>runs</small>
              </dd>
            </div>
            <div>
              <dt>Average pace</dt>
              <dd>
                {stats.pace}
                <small>/km</small>
              </dd>
            </div>
            <div>
              <dt>Time running</dt>
              <dd>
                {number(stats.seconds / 3600, 1)}
                <small>hrs</small>
              </dd>
            </div>
          </dl>
          <section
            id="heatmap"
            className="calendar-panel"
            aria-labelledby="calendar-title"
          >
            <div className="panel-heading">
              <div>
                <span className="eyebrow">FREQUENCY / KM PER DAY</span>
                <h3 id="calendar-title">Heatmap</h3>
                {year === 'All time' && (
                  <p>显示 {calendarYear} · 切换年份查看历史热力图</p>
                )}
              </div>
              <span className="calendar-year">{calendarYear}</span>
            </div>
            <RunCalendar
              year={calendarYear}
              runs={calendarRuns}
              selectedDate={day}
              onSelect={(date) => {
                setDay(day === date ? '' : date);
                setMonth(null);
                setQuery('');
                setLimit(8);
                showJournal();
              }}
            />
          </section>
          <div className="training-grid">
            <div className="hero-map-card">
              <div className="map-heading">
                <div>
                  <span className="eyebrow">LOCATION</span>
                  <h2>
                    {activeCity ? cityName(activeCity[0]) : 'My running routes'}
                    <span className="map-heading-dot">↗</span>
                  </h2>
                </div>
                {cities.length > 1 && (
                  <label className="city-select">
                    <span className="sr-only">Map location</span>
                    <select
                      value={activeCity?.[0] || ''}
                      onChange={(event) => setCity(event.target.value)}
                    >
                      {cities.map(([name]) => (
                        <option key={name} value={name}>
                          {cityName(name)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {mapRuns.length ? (
                <RouteMap
                  key={`${year}-${activeCity?.[0]}`}
                  runs={mapRuns}
                  onSelect={openRun}
                />
              ) : (
                <div className="no-route">
                  Routes will appear here when GPS recordings are available.
                </div>
              )}
              <div className="map-bottom">
                <span>{mapRuns.length} GPS ROUTES</span>
                <a href="#routes">
                  Routes <Arrow />
                </a>
              </div>
            </div>{' '}
            <div className="insight-grid">
              <section className="chart-panel" aria-labelledby="chart-title">
                <div className="panel-heading">
                  <div>
                    <h3 id="chart-title">
                      {year === 'All time'
                        ? 'Yearly distance'
                        : 'Monthly distance'}
                    </h3>
                    <p>KM</p>
                  </div>
                  <span className="chart-key">
                    <i />
                    {year}
                  </span>
                </div>
                <DistanceChart
                  values={chartValues}
                  labels={chartLabels}
                  selected={month}
                  onSelect={(index) => {
                    if (year === 'All time') {
                      changeYear(chartLabels[index]);
                    } else {
                      setMonth(month === index ? null : index);
                      setDay('');
                      setLimit(8);
                      showJournal();
                    }
                  }}
                />
              </section>
              <aside className="milestone-panel">
                <span className="eyebrow">RECORDS</span>
                <h3>Longest run</h3>
                <div className="milestone-top">
                  <strong>
                    {longest ? number(longest.distance / 1000, 2) : '—'}
                  </strong>
                  <span>km</span>
                </div>
                {longest && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => openRun(longest)}
                  >
                    {formatDate(longest.start_date_local)} <Arrow diagonal />
                  </button>
                )}
                <div className="milestone-bottom">
                  <div>
                    <strong>
                      {stats.longestStreak}
                      <small> days</small>
                    </strong>
                    <span>Longest running streak</span>
                  </div>
                  <div>
                    <strong>
                      {stats.heartRate || '—'}
                      <small> bpm</small>
                    </strong>
                    <span>Time-weighted avg. heart rate</span>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>
        <RoutePoster
          runs={runs}
          year={year}
          years={years}
          onYearChange={changeYear}
        />
        {featured.length > 0 && (
          <section
            id="routes"
            className="routes-section"
            aria-labelledby="routes-title"
          >
            <div className="section-heading">
              <div>
                <span className="eyebrow">03 / SELECTED ROUTES</span>
                <h2 id="routes-title">Routes</h2>
              </div>
              <span className="section-aside">{year}</span>
            </div>
            <div className="route-cards">
              {featured.map(({ run, label }, index) => (
                <button
                  type="button"
                  key={run.run_id}
                  className={`route-card route-card-${index}`}
                  onClick={() => openRun(run)}
                >
                  <div className="route-card-top">
                    <span className="eyebrow">{label}</span>
                    <Arrow diagonal />
                  </div>
                  <div className="route-art">
                    <RouteDrawing run={run} />
                  </div>
                  <div className="route-card-bottom">
                    <div>
                      <h3>
                        {cityFor(run) === 'Other places'
                          ? run.name
                          : cityName(cityFor(run))}
                      </h3>
                      <span>{formatDate(run.start_date_local)}</span>
                    </div>
                    <strong>
                      {number(run.distance / 1000, 2)}
                      <small> km</small>
                    </strong>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        <section
          id="journal"
          className="runs-section"
          aria-labelledby="journal-title"
        >
          <div className="section-heading">
            <div>
              <span className="eyebrow">04 / LOG</span>
              <h2 id="journal-title">Runs</h2>
            </div>
            <label className="search-field">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="10.5"
                  cy="10.5"
                  r="6.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path d="m16 16 5 5" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <input
                type="search"
                placeholder="Search name, place, date"
                aria-label="Search runs by name, city, or date"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(8);
                }}
              />
            </label>
          </div>
          <div className="journal-filter-line">
            <span aria-live="polite">
              {number(filteredRuns.length)} runs · {year}
              {month !== null ? ` · ${months[month]}` : ''}
              {day ? ` · ${formatDate(day)}` : ''}
            </span>
            {(month !== null || day || query) && (
              <button
                type="button"
                className="text-link"
                onClick={clearFilters}
              >
                Clear filters ×
              </button>
            )}
          </div>
          <div className="run-table-wrap">
            <table className="run-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Run / location</th>
                  <th scope="col">Distance</th>
                  <th scope="col">Avg. pace</th>
                  <th scope="col" className="hide-small">
                    Moving time
                  </th>
                  <th scope="col" className="hide-medium">
                    Heart rate
                  </th>
                  <th scope="col">
                    <span className="sr-only">Open run</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRuns.slice(0, limit).map((run) => (
                  <tr key={run.run_id}>
                    <td>
                      <time dateTime={dateKey(run)}>
                        <strong>
                          {formatDate(run.start_date_local, {
                            year: undefined,
                          })}
                        </strong>
                        <span>{run.start_date_local.slice(0, 4)}</span>
                      </time>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="run-name"
                        onClick={() => openRun(run)}
                      >
                        {run.name || 'Running'}
                        <span>
                          {cityName(cityFor(run))}
                          {!hasRoute(run) ? ' · Indoor / no GPS' : ''}
                        </span>
                      </button>
                    </td>
                    <td className="distance-cell">
                      {number(run.distance / 1000, 2)}
                      <small> km</small>
                    </td>
                    <td className="pace-cell">
                      {pace(secondsForRun(run), run.distance)}
                      <small> /km</small>
                    </td>
                    <td className="hide-small">
                      {duration(secondsForRun(run))}
                    </td>
                    <td className="hide-medium heart-cell">
                      {run.average_heartrate
                        ? Math.round(run.average_heartrate)
                        : '—'}
                      <small> bpm</small>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="row-arrow"
                        aria-label={`View ${run.name} on ${dateKey(run)}`}
                        onClick={() => openRun(run)}
                      >
                        <Arrow diagonal />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filteredRuns.length && (
            <div className="empty-state">
              <h3>No runs found.</h3>
              <p>Try another place, date, or name.</p>
              <button
                type="button"
                className="secondary-button"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            </div>
          )}
          <div className="journal-bottom">
            <span>
              Showing {Math.min(limit, filteredRuns.length)} of{' '}
              {filteredRuns.length} runs
            </span>
            {limit < filteredRuns.length && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setLimit((value) => value + 12)}
              >
                Load more <span>↓</span>
              </button>
            )}
            <a className="text-link" href="#overview">
              Back to overview ↑
            </a>
          </div>
        </section>
        <TennisJournal activities={activities} year={year} onSelect={openRun} />
      </main>
      <footer className="site-footer">
        <span>Hannah Yan / Running archive</span>
        <span>
          {latestRecord
            ? `Latest activity · ${formatDate(latestRecord)}`
            : 'No activities'}
        </span>
        <a
          href="https://github.com/superfloating7/running_page"
          target="_blank"
          rel="noreferrer"
        >
          GitHub <Arrow diagonal />
        </a>
      </footer>
      <a className="footer-wordmark" href="#top" aria-label="Back to top">
        HANNAH<span>↗</span>
      </a>
      {selectedRun && (
        <RunDetail
          key={selectedRun.run_id}
          run={selectedRun}
          onClose={closeRun}
        />
      )}
    </div>
  );
}
