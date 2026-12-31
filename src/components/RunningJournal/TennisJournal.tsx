import type { Activity } from '@/utils/utils';
import Arrow from './Arrow';
import {
  dateKey,
  duration,
  formatDate,
  isTennis,
  number,
  sessionSeconds,
} from '@/utils/runningStats';

export default function TennisJournal({
  activities,
  year,
  onSelect,
}: {
  activities: Activity[];
  year: string;
  onSelect: (_activity: Activity) => void;
}) {
  const sessions = activities
    .filter(
      (activity) =>
        isTennis(activity) &&
        (year === 'All time' || activity.start_date_local.startsWith(year))
    )
    .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local));
  const seconds = sessions.reduce(
    (sum, activity) => sum + sessionSeconds(activity),
    0
  );
  const days = new Set(sessions.map(dateKey)).size;
  return (
    <section
      id="tennis"
      className="tennis-section"
      aria-labelledby="tennis-title"
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">05 / TENNIS</span>
          <h2 id="tennis-title">Tennis</h2>
        </div>
        <span className="sport-badge">TENNIS · {year}</span>
      </div>
      <div className="tennis-panel">
        <div className="tennis-intro">
          <p>网球 · 独立统计</p>
        </div>
        <dl className="tennis-stats">
          <div>
            <dt>Sessions</dt>
            <dd>{sessions.length}</dd>
          </div>
          <div>
            <dt>Recorded time</dt>
            <dd>
              {number(seconds / 3600, 1)}
              <small> hrs</small>
            </dd>
          </div>
          <div>
            <dt>Active days</dt>
            <dd>{days}</dd>
          </div>
        </dl>
      </div>
      <details className="tennis-log">
        <summary>
          View {sessions.length} tennis sessions <span>＋</span>
        </summary>
        <div className="tennis-entries">
          {sessions.length ? (
            sessions.map((activity) => (
              <button
                type="button"
                key={activity.run_id}
                className="tennis-entry"
                onClick={() => onSelect(activity)}
              >
                <time dateTime={dateKey(activity)}>
                  {formatDate(activity.start_date_local)}
                </time>
                <strong>{activity.name}</strong>
                <span>{duration(sessionSeconds(activity))}</span>
                <Arrow direction="up-right" />
              </button>
            ))
          ) : (
            <p className="muted">No tennis sessions recorded for this year.</p>
          )}
        </div>
      </details>
    </section>
  );
}
