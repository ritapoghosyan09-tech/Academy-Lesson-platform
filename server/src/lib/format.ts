// Server-side date formatting for emails, using the academy's preferences.
import type { DateFormat, TimeFormat } from "@shared/enums";

export function formatDateTime(d: Date | string, o: { timeZone: string; dateFormat: DateFormat; timeFormat: TimeFormat }) {
  const date = new Date(d);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: o.timeZone, day: "2-digit", month: "short", year: "numeric", weekday: "short" }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  const day = o.dateFormat === "MDY" ? `${parts.weekday}, ${parts.month} ${Number(parts.day)}, ${parts.year}` : o.dateFormat === "YMD" ? `${parts.weekday}, ${parts.year} ${parts.month} ${parts.day}` : `${parts.weekday}, ${Number(parts.day)} ${parts.month} ${parts.year}`;
  const time = new Intl.DateTimeFormat(o.timeFormat === "12h" ? "en-US" : "en-GB", { timeZone: o.timeZone, hour: "numeric", minute: "2-digit", hour12: o.timeFormat === "12h" }).format(date);
  return `${day}, ${time}`;
}
