import type { Activity } from './utils';

const runningTypes = new Set([
  'run',
  'running',
  'track_running',
  'trail_running',
  'treadmill_running',
  'virtualrun',
  'virtual_run',
  'trailrun',
]);

export function activitySport(
  activity: Activity
): 'running' | 'tennis' | 'other' {
  const source = activity.source_type?.trim().toLowerCase();
  const kind = activity.type.trim().toLowerCase();
  const authoritative = source && !['other', 'generic', 'all'].includes(source);
  const type = authoritative ? source : kind;
  if (['tennis', 'tennis_v2'].includes(type)) return 'tennis';
  if (
    ['racket', 'racket_sport'].includes(type) &&
    ['tennis', 'tennis_v2'].includes(activity.subtype?.toLowerCase())
  )
    return 'tennis';
  if (
    !authoritative &&
    ['run', 'running', 'other', 'generic', ''].includes(type)
  ) {
    if (/(?:^|\s)tennis$|网球(?:训练)?$/i.test(activity.name.trim()))
      return 'tennis';
    if (
      /(?:^|\s)badminton$|羽毛球$|^indoor cycling$/i.test(activity.name.trim())
    )
      return 'other';
  }
  return runningTypes.has(type) ? 'running' : 'other';
}
export const isRun = (activity: Activity) =>
  activitySport(activity) === 'running';
export const isTennis = (activity: Activity) =>
  activitySport(activity) === 'tennis';
export const dateKey = (activity: Activity) =>
  activity.start_date_local.slice(0, 10);
export const number = (value: number, decimals = 0) =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export function secondsForRun(activity: Activity) {
  const match = activity.moving_time?.match(
    /^(?:(\d+) days?, )?(\d+):(\d+):(\d+(?:\.\d+)?)$/
  );
  if (match) {
    const seconds =
      Number(match[1] || 0) * 86400 +
      Number(match[2]) * 3600 +
      Number(match[3]) * 60 +
      Number(match[4]);
    if (seconds > 0) return seconds;
  }
  return activity.average_speed > 0
    ? activity.distance / activity.average_speed
    : 0;
}

export function pace(seconds: number, meters: number) {
  if (!(seconds > 0 && meters > 0)) return '—';
  const value = Math.round(seconds / (meters / 1000));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

export const sessionSeconds = (activity: Activity) =>
  secondsForRun(
    activity.elapsed_time
      ? { ...activity, moving_time: activity.elapsed_time }
      : activity
  );

export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
    : `${minutes}m`;
}

export function formatDate(
  value: string,
  options?: Intl.DateTimeFormatOptions
) {
  return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
      ...options,
    }
  );
}

export function summarize(runs: Activity[]) {
  let meters = 0,
    seconds = 0,
    paceMeters = 0,
    heartTotal = 0,
    heartSeconds = 0;
  const days = new Set<string>();
  for (const run of runs) {
    const time = secondsForRun(run);
    meters += Math.max(0, run.distance || 0);
    if (time > 0 && run.distance > 0) {
      seconds += time;
      paceMeters += run.distance;
    }
    if (run.average_heartrate && time > 0) {
      heartTotal += run.average_heartrate * time;
      heartSeconds += time;
    }
    days.add(dateKey(run));
  }
  let streak = 0,
    longestStreak = 0,
    previous = 0;
  for (const day of [...days].sort()) {
    const current = Date.parse(`${day}T00:00:00Z`);
    streak = current - previous === 86400000 ? streak + 1 : 1;
    longestStreak = Math.max(streak, longestStreak);
    previous = current;
  }
  return {
    meters,
    seconds,
    count: runs.length,
    days: days.size,
    longestStreak,
    pace: pace(seconds, paceMeters),
    heartRate: heartSeconds ? Math.round(heartTotal / heartSeconds) : null,
  };
}

export const months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function monthlyDistances(runs: Activity[]) {
  const distances = Array<number>(12).fill(0);
  runs.forEach((run) => {
    distances[Number(run.start_date_local.slice(5, 7)) - 1] +=
      Math.max(0, run.distance || 0) / 1000;
  });
  return distances;
}

export function calendarDays(year: string, runs: Activity[]) {
  const totals = new Map<string, number>();
  runs.forEach((run) =>
    totals.set(
      dateKey(run),
      (totals.get(dateKey(run)) || 0) + Math.max(0, run.distance || 0) / 1000
    )
  );
  const start = Date.UTC(Number(year), 0, 1);
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const end = Date.UTC(Number(year) + 1, 0, 1);
  return Array.from({ length: (end - start) / 86400000 }, (_, index) => {
    const date = new Date(start + index * 86400000).toISOString().slice(0, 10);
    return {
      date,
      km: totals.get(date) || 0,
      column: Math.floor((index + offset) / 7),
      row: (index + offset) % 7,
    };
  });
}
