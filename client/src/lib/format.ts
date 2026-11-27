import { useConfig } from "./auth";
import type { AppConfig } from "@shared/types";

function parts(d: Date, tz: string) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric", weekday: "short" }).formatToParts(d).map((p) => [p.type, p.value]));
}

export function makeFormat(c: AppConfig) {
  const date = (v: string | Date | null | undefined) => {
    if (!v) return "—";
    const p = parts(new Date(v), c.timeZone);
    const day = Number(p.day);
    return c.dateFormat === "MDY" ? `${p.month} ${day}, ${p.year}` : c.dateFormat === "YMD" ? `${p.year}-${p.month}-${p.day}` : `${day} ${p.month} ${p.year}`;
  };
  const time = (v: string | Date | null | undefined) =>
    v ? new Intl.DateTimeFormat(c.timeFormat === "12h" ? "en-US" : "en-GB", { timeZone: c.timeZone, hour: "numeric", minute: "2-digit", hour12: c.timeFormat === "12h" }).format(new Date(v)) : "—";
  const dateTime = (v: string | Date | null | undefined) => (v ? `${date(v)}, ${time(v)}` : "—");
  const weekday = (v: string | Date | null | undefined) => (v ? parts(new Date(v), c.timeZone).weekday : "");
  const day = (v: string | Date | null | undefined) => (v ? String(Number(parts(new Date(v), c.timeZone).day)) : "–");
  const month = (v: string | Date | null | undefined) => (v ? parts(new Date(v), c.timeZone).month : "TBD");
  /** Lesson date, or a clear label while the lesson has no date yet. */
  const lessonDate = (v: string | Date | null | undefined) => (v ? dateTime(v) : "Not scheduled");
  const today = () => new Intl.DateTimeFormat("en-GB", { timeZone: c.timeZone, weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return { date, time, dateTime, weekday, day, month, today, lessonDate, tz: c.timeZone };
}

export const useFormat = () => makeFormat(useConfig());

export function relative(v: string | Date | null | undefined, now = new Date()) {
  if (!v) return "";
  const diff = new Date(v).getTime() - now.getTime();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60_000) return diff < 0 ? "just now" : "in a moment";
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 45 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), "day");
  return rtf.format(Math.round(diff / (30 * 86_400_000)), "month");
}

export function initials(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}
