/**
 * Date/time formatting. All values are stored as UTC in the DB; formatting to
 * the user's timezone/locale happens here, at render time, and only here.
 */

const DEFAULT_LOCALE = "en-US";

function formatter(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, options);
}

/** "Nov 7, 2026" — publish dates across the site. */
export function formatDate(date: Date | string, locale: string = DEFAULT_LOCALE): string {
  return formatter(locale, { dateStyle: "medium", timeZone: "utc" }).format(new Date(date));
}

/** "Nov 7, 2026, 14:30" — order history, audit logs. */
export function formatDateTime(date: Date | string, locale: string = DEFAULT_LOCALE): string {
  return formatter(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "utc" }).format(
    new Date(date),
  );
}

/** Localized date input value for <input type="date"> (YYYY-MM-DD, UTC). */
export function isoDate(date: Date | string): string {
  return new Date(date).toISOString().slice(0, 10);
}

/** "just now" / "3h ago" / "5d ago" — relative timestamps on comments. */
export function relativeTime(date: Date | string, locale: string = DEFAULT_LOCALE): string {
  const diffMs = Date.now() - new Date(date).getTime();
  const diffMin = Math.round(diffMs / 60_000);
  if (diffMin < 1) return "just now";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (diffMin < 60) return rtf.format(-diffMin, "minute");
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return rtf.format(-diffHr, "hour");
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return rtf.format(-diffDay, "day");
  const diffMonth = Math.round(diffDay / 30);
  if (diffMonth < 12) return rtf.format(-diffMonth, "month");
  return rtf.format(-Math.round(diffMonth / 12), "year");
}

/** Start of the current week (Monday-based), for "this week" revenue KPIs. */
export function startOfWeek(now: Date = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d;
}

/** Start of the current month (UTC), for "this month" revenue KPIs. */
export function startOfMonth(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Start of today (UTC), for "today" revenue KPIs. */
export function startOfDay(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
