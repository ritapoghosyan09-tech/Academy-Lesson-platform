// Time-zone helpers. Lesson times are entered as wall-clock time in the academy's
// time zone (Settings) and stored as UTC instants.

function partsInZone(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p: Record<string, string> = {};
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour % 24, minute: +p.minute, second: +p.second };
}

/** Minutes the zone is ahead of UTC at the given instant. */
export function zoneOffsetMinutes(date: Date, timeZone: string) {
  const p = partsInZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

export const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-03T18:30" in `timeZone` → UTC Date. */
export function zonedLocalToUtc(local: string, timeZone: string): Date {
  const m = local.match(LOCAL_DATETIME);
  if (!m) throw new Error(`Invalid local date-time "${local}"`);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ts = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  ts = guess - zoneOffsetMinutes(new Date(ts), timeZone) * 60000; // second pass for DST edges
  return new Date(ts);
}

/** UTC instant → "YYYY-MM-DDTHH:mm" wall-clock time in `timeZone`. */
export function utcToZonedLocal(date: Date | string, timeZone: string) {
  const p = partsInZone(new Date(date), timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function dayKey(date: Date | string, timeZone: string) {
  return utcToZonedLocal(date, timeZone).slice(0, 10);
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
