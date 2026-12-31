import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  calendarDays,
  isRun,
  isTennis,
  monthlyDistances,
  pace,
  secondsForRun,
  summarize,
} from '../src/utils/runningStats.ts';

const run = (overrides = {}) => ({
  run_id: 1,
  name: 'Running',
  type: 'Run',
  subtype: '',
  distance: 5000,
  moving_time: '0:30:00',
  average_speed: 5000 / 1800,
  average_heartrate: 140,
  start_date_local: '2024-02-28 08:00:00',
  ...overrides,
});

test('tennis stays separate in running totals, monthly charts, and heatmaps', () => {
  const running = run();
  const tennis = run({
    run_id: 2,
    name: 'Evening session',
    type: 'Run',
    source_type: 'tennis_v2',
    distance: 50000,
  });
  assert.ok(isTennis(tennis));
  assert.equal(isRun(tennis), false);
  assert.ok(isRun(run({ name: 'Tennis', source_type: 'running' })));
  assert.ok(isTennis(run({ name: 'Minhang Tennis' })));
  const runs = [running, tennis].filter(isRun);
  assert.equal(summarize(runs).meters, 5000);
  assert.equal(monthlyDistances(runs)[1], 5);
  assert.equal(
    calendarDays('2024', runs).find((day) => day.date === '2024-02-28').km,
    5
  );
});

test('running classification excludes non-running sports and known misclassified imports', () => {
  for (const type of [
    'Run',
    'track_running',
    'trail_running',
    'treadmill_running',
  ])
    assert.ok(isRun(run({ type })));
  for (const type of ['tennis_v2', 'hiking', 'paddelball'])
    assert.equal(isRun(run({ type })), false);
  for (const name of ['Tennis', 'Badminton', 'Indoor Cycling'])
    assert.equal(isRun(run({ name })), false);
  assert.ok(isRun(run({ name: 'Treadmill Running', subtype: 'indoor' })));
});

test('pace uses total moving time and distance, and heart rate is time weighted', () => {
  const result = summarize([
    run(),
    run({ distance: 15000, moving_time: '1:15:00', average_heartrate: 160 }),
  ]);
  assert.equal(result.meters, 20000);
  assert.equal(result.pace, '5:15');
  assert.equal(result.heartRate, 154);
  assert.equal(
    secondsForRun(run({ moving_time: '1 day, 01:02:03.5' })),
    90123.5
  );
  assert.equal(
    secondsForRun(run({ moving_time: '', average_speed: 2.5 })),
    2000
  );
  assert.equal(pace(359.6, 1000), '6:00');
  assert.equal(pace(0, 0), '—');
  assert.equal(summarize([]).heartRate, null);
});

test('streak counts unique consecutive local dates regardless of activity order', () => {
  const dates = [
    '2024-03-01',
    '2024-02-28',
    '2024-02-29',
    '2024-02-28',
    '2024-03-03',
  ];
  const summary = summarize(
    dates.map((date) =>
      run({ start_date_local: `${date} 08:00:00`, streak: 99 })
    )
  );
  assert.equal(summary.longestStreak, 3);
  assert.equal(summary.days, 4);
});

test('calendar handles leap years, Monday alignment, and multiple runs per day', () => {
  const calendar = calendarDays('2024', [run(), run({ distance: 3000 })]);
  assert.equal(calendar.length, 366);
  assert.equal(calendar[0].row, 0);
  assert.equal(calendar.find((day) => day.date === '2024-02-28').km, 8);
  assert.equal(calendar.at(-1).date, '2024-12-31');
  assert.equal(calendarDays('2026', [])[0].row, 3);
});

test('the real dataset reconciles across summaries, charts, and calendars', () => {
  const activities = JSON.parse(
    readFileSync(
      new URL('../src/static/activities.json', import.meta.url),
      'utf8'
    )
  );
  for (const year of new Set(
    activities.map((activity) => activity.start_date_local.slice(0, 4))
  )) {
    const runs = activities.filter(
      (activity) =>
        isRun(activity) && activity.start_date_local.startsWith(year)
    );
    const km = summarize(runs).meters / 1000;
    assert.ok(
      Math.abs(
        monthlyDistances(runs).reduce((sum, value) => sum + value, 0) - km
      ) < 1e-8
    );
    assert.ok(
      Math.abs(
        calendarDays(year, runs).reduce((sum, day) => sum + day.km, 0) - km
      ) < 1e-8
    );
  }
});
