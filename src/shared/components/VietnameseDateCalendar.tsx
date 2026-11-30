import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { calendarDate, validCalendarDate } from '../lib/calendar';
import styles from './VietnameseDateCalendar.module.css';

const dayMilliseconds = 86_400_000;
const firstSupportedDay = Date.parse('0001-01-01T00:00:00Z');
const lastSupportedDay = Date.parse('9999-12-31T00:00:00Z');
const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const monthFormat = new Intl.DateTimeFormat('vi-VN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function dateTimestamp(value: string | undefined, fallback: number) {
  return value && validCalendarDate(value) ? Date.parse(`${value}T00:00:00Z`) : fallback;
}

function monthEnd(monthStart: Date) {
  const end = new Date(monthStart);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end;
}

function shiftMonth(timestamp: number, amount: number) {
  const date = new Date(timestamp);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  date.setUTCDate(Math.min(day, monthEnd(date).getUTCDate()));
  return date.getTime();
}

function weekdayIndex(timestamp: number) {
  return (new Date(timestamp).getUTCDay() + 6) % 7;
}

export function VietnameseDateCalendar({
  value,
  today: tripToday,
  min,
  max,
  onSelect,
}: {
  value: string;
  today?: string | undefined;
  min?: string | undefined;
  max?: string | undefined;
  onSelect: (day: string) => void;
}) {
  const [localToday] = useState(() => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return calendarDate(Date.now(), timezone);
  });
  const today = tripToday ?? localToday;
  const [cursor, setCursor] = useState<{ anchor: number; day: number; focus: boolean }>();
  const monthLabelId = useId();
  const activeButton = useRef<HTMLButtonElement>(null);

  const earliest = Math.max(dateTimestamp(min, firstSupportedDay), firstSupportedDay);
  const latest = Math.min(dateTimestamp(max, lastSupportedDay), lastSupportedDay);
  const clamp = (day: number) => Math.min(Math.max(day, earliest), latest);
  const selectedDay = dateTimestamp(value, NaN);
  const anchor =
    selectedDay >= earliest && selectedDay <= latest
      ? selectedDay
      : clamp(dateTimestamp(today, firstSupportedDay));
  const activeDay = cursor?.anchor === anchor ? clamp(cursor.day) : anchor;
  const monthStart = new Date(activeDay);
  monthStart.setUTCDate(1);
  const lastOfMonth = monthEnd(monthStart);
  const leadingDays = weekdayIndex(monthStart.getTime());
  const daysInMonth = lastOfMonth.getUTCDate();
  const weeks = Math.ceil((leadingDays + daysInMonth) / weekdays.length);

  useLayoutEffect(() => {
    if (cursor?.focus) activeButton.current?.focus();
  }, [cursor]);

  const moveTo = (day: number, focus = false) => setCursor({ anchor, day: clamp(day), focus });

  function moveWithKeyboard(event: KeyboardEvent<HTMLTableElement>) {
    const dayOfWeek = weekdayIndex(activeDay);
    const dayOffsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -dayOfWeek,
      End: 6 - dayOfWeek,
    };
    const offset = dayOffsets[event.key];
    if (offset !== undefined) {
      event.preventDefault();
      moveTo(activeDay + offset * dayMilliseconds, true);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const months = event.shiftKey ? 12 : 1;
      moveTo(shiftMonth(activeDay, event.key === 'PageUp' ? -months : months), true);
    }
  }

  return (
    <div className={styles.calendar}>
      <div className={styles.navigation}>
        <button
          type="button"
          className={styles.monthButton}
          aria-label="Tháng trước"
          disabled={monthStart.getTime() <= earliest}
          onClick={() => moveTo(shiftMonth(activeDay, -1))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span id={monthLabelId} className={styles.month} aria-live="polite">
          {monthFormat.format(monthStart)}
        </span>
        <button
          type="button"
          className={styles.monthButton}
          aria-label="Tháng sau"
          disabled={lastOfMonth.getTime() >= latest}
          onClick={() => moveTo(shiftMonth(activeDay, 1))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <table
        className={styles.days}
        role="grid"
        aria-labelledby={monthLabelId}
        onKeyDown={moveWithKeyboard}
      >
        <thead>
          <tr>
            {weekdays.map((weekday) => (
              <th key={weekday} scope="col">
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: weeks }, (_, week) => (
            <tr key={week}>
              {weekdays.map((weekday, index) => {
                const dayNumber = week * weekdays.length + index - leadingDays + 1;
                if (dayNumber < 1 || dayNumber > daysInMonth) return <td key={weekday} />;
                const timestamp = monthStart.getTime() + (dayNumber - 1) * dayMilliseconds;
                const iso = new Date(timestamp).toISOString().slice(0, 10);
                const isActive = timestamp === activeDay;
                return (
                  <td key={weekday}>
                    <button
                      ref={isActive ? activeButton : undefined}
                      type="button"
                      className={styles.day}
                      aria-label={iso.split('-').reverse().join('/')}
                      aria-current={iso === today ? 'date' : undefined}
                      aria-pressed={iso === value}
                      disabled={timestamp < earliest || timestamp > latest}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => onSelect(iso)}
                    >
                      {dayNumber}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
