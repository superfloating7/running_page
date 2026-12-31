import { useEffect, useRef } from 'react';
import type { Activity } from '@/utils/utils';
import {
  duration,
  formatDate,
  number,
  pace,
  secondsForRun,
  sessionSeconds,
  isTennis,
} from '@/utils/runningStats';
import RouteMap, { hasRoute } from './RouteMap';

export default function RunDetail({
  run,
  onClose,
}: {
  run: Activity;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialogRef.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  const tennis = isTennis(run);
  const seconds = tennis ? sessionSeconds(run) : secondsForRun(run);
  return (
    <dialog
      ref={dialogRef}
      className="run-dialog"
      aria-labelledby="run-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-heading">
          <span className="eyebrow">{tennis ? 'TENNIS' : 'RUNNING'}</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Close run details"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <h2 id="run-detail-title">{run.name || 'Running'}</h2>
        <p className="muted">
          {formatDate(run.start_date_local)} ·{' '}
          {run.start_date_local.slice(11, 16)}
        </p>
        {tennis ? (
          <div className="tennis-detail-banner">
            <span className="sport-badge">TENNIS</span>
          </div>
        ) : hasRoute(run) ? (
          <RouteMap runs={[run]} onSelect={() => {}} />
        ) : (
          <div className="no-route">
            This is an indoor activity or has no outdoor GPS route. Recorded
            distance and time are shown below.
          </div>
        )}
        {!tennis && run.route_status === 'partial' && (
          <p className="detail-note">
            佳明原始 GPS 仅记录了部分路线（约{' '}
            {number((run.gps_distance || 0) / 1000, 2)} km）。
            本次跑步保留实际里程，不收录到轨迹海报。
          </p>
        )}
        <dl className="detail-stats">
          {!tennis && (
            <div>
              <dt>Distance</dt>
              <dd>
                {number(run.distance / 1000, 2)} <small>km</small>
              </dd>
            </div>
          )}
          <div>
            <dt>{tennis ? 'Recorded time' : 'Moving time'}</dt>
            <dd>{duration(seconds)}</dd>
          </div>
          {!tennis && (
            <div>
              <dt>Avg. pace</dt>
              <dd>
                {pace(seconds, run.distance)} <small>/km</small>
              </dd>
            </div>
          )}
          <div>
            <dt>Avg. heart rate</dt>
            <dd>
              {run.average_heartrate ? Math.round(run.average_heartrate) : '—'}{' '}
              <small>bpm</small>
            </dd>
          </div>
          {!tennis && (
            <div>
              <dt>Elevation gain</dt>
              <dd>
                {run.elevation_gain != null ? number(run.elevation_gain) : '—'}{' '}
                <small>m</small>
              </dd>
            </div>
          )}
          <div>
            <dt>Activity</dt>
            <dd className="detail-type">{run.type.replaceAll('_', ' ')}</dd>
          </div>
        </dl>
        <p className="detail-note">
          {tennis
            ? 'Tennis sessions are excluded from running distance, pace, and heatmap.'
            : 'Pace is calculated from recorded moving time and distance.'}
        </p>
      </div>
    </dialog>
  );
}
