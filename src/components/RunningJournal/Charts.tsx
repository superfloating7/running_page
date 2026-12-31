import type { CSSProperties } from 'react';
import type { Activity } from '@/utils/utils';
import { calendarDays, months, number } from '@/utils/runningStats';

export function DistanceChart({
  values,
  labels,
  selected,
  onSelect,
}: {
  values: number[];
  labels: string[];
  selected: number | null;
  onSelect: (_index: number) => void;
}) {
  const maximum = Math.max(...values, 1);
  const ceiling =
    Math.ceil(maximum / (maximum > 500 ? 500 : 50)) *
    (maximum > 500 ? 500 : 50);
  return (
    <div className="distance-chart">
      <div className="chart-grid" aria-hidden="true">
        {[ceiling, ceiling / 2, 0].map((value) => (
          <div key={value}>
            <span>{number(value)}</span>
          </div>
        ))}
      </div>
      <div className="chart-columns">
        {values.map((value, index) => (
          <button
            type="button"
            key={labels[index]}
            className={`chart-column ${selected === index ? 'is-selected' : ''}`}
            aria-label={`${labels[index]} · ${number(value, 1)} km. Filter runs.`}
            aria-pressed={selected === index}
            onClick={() => onSelect(index)}
            disabled={!value}
          >
            <span className="bar-track">
              <span
                className={`chart-bar ${value === maximum ? 'peak-bar' : ''}`}
                style={{
                  height: `${Math.max(value ? 1 : 0, (value / ceiling) * 100)}%`,
                }}
              >
                <span className="bar-value">{number(value, 1)}</span>
              </span>
            </span>
            <span className="bar-label">{labels[index]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RunCalendar({
  year,
  runs,
  selectedDate,
  onSelect,
}: {
  year: string;
  runs: Activity[];
  selectedDate: string;
  onSelect: (_date: string) => void;
}) {
  const days = calendarDays(year, runs);
  const columns = days[days.length - 1].column + 1;
  const activeDays = days.filter((day) => day.km > 0).length;
  return (
    <>
      <div
        className="calendar-scroll"
        tabIndex={0}
        aria-label={`${year} running calendar, scroll horizontally on smaller screens`}
      >
        <div
          className="calendar"
          style={{ '--weeks': columns } as CSSProperties}
        >
          <div className="calendar-months">
            {days
              .filter((day) => day.date.endsWith('-01'))
              .map((day) => (
                <span
                  key={day.date}
                  style={{ gridColumn: `${day.column + 1} / span 2` }}
                >
                  {months[Number(day.date.slice(5, 7)) - 1]}
                </span>
              ))}
          </div>
          <div className="calendar-weekdays" aria-hidden="true">
            <span>Mon</span>
            <span>Wed</span>
            <span>Fri</span>
          </div>
          <div className="calendar-cells">
            {days.map((day) => (
              <button
                key={day.date}
                type="button"
                className={`calendar-cell level-${day.km === 0 ? 0 : day.km < 5 ? 1 : day.km < 10 ? 2 : day.km < 20 ? 3 : 4} ${selectedDate === day.date ? 'selected-day' : ''}`}
                style={{ gridColumn: day.column + 1, gridRow: day.row + 1 }}
                title={`${day.date} · ${number(day.km, 1)} km`}
                aria-label={`${day.date} · ${number(day.km, 1)} km`}
                aria-pressed={selectedDate === day.date}
                disabled={!day.km}
                onClick={() => onSelect(day.date)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="calendar-footer">
        <span>
          <strong>{activeDays}</strong> running days · {year}
        </span>
        <div className="calendar-legend">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} className={`level-${level}`} />
          ))}
          <span>More</span>
        </div>
      </div>
    </>
  );
}
