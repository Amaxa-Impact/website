// Calendar dates are ISO strings (YYYY-MM-DD), as in the rest of the app.

const DAY_MS = 86_400_000;

function epochDay(iso: string): number {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function addDays(iso: string, days: number): string {
  return new Date((epochDay(iso) + days) * DAY_MS).toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    addDays(value, 0) === value
  );
}

/** The session week for a date: start week is 1, clamped to the guide's length. */
export function currentWeek(
  startDate: string,
  today: string,
  totalWeeks: number,
): number {
  const week = Math.floor((epochDay(today) - epochDay(startDate)) / 7) + 1;
  return Math.min(Math.max(week, 1), Math.max(totalWeeks, 1));
}

/** The default schedule: one session a week from the start date. */
export function weeklyDates(startDate: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(startDate, i * 7));
}

/** Sessions have no time of day. By the second UTC day after, 24 hours have passed. */
export function reminderCutoff(today: string): string {
  return addDays(today, -2);
}

export function todayUtc(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
