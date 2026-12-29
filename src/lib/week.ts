const TIME_ZONE = "Australia/Perth";

export function perthToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function mondayOf(ymd: string): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day);
  const weekday = new Date(utc).getUTCDay();
  const daysFromMonday = weekday === 0 ? 6 : weekday - 1;
  return new Date(utc - daysFromMonday * 86_400_000).toISOString().slice(0, 10);
}

export function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function formatWeekRange(weekStart: string): string {
  const start = formatDay(weekStart);
  const end = formatDay(addDays(weekStart, 6));
  return `${start} – ${end}`;
}

function formatDay(ymd: string): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatItemDate(ymd: string): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function weekEnd(weekStart: string): string {
  return addDays(weekStart, 6);
}

export function isDateInWeek(ymd: string, weekStart: string): boolean {
  return ymd >= weekStart && ymd <= weekEnd(weekStart);
}

export function currentWeekStart(now = new Date()): string {
  return mondayOf(perthToday(now));
}
