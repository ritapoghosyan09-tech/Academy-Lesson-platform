import { eq } from "drizzle-orm";
import type { SettingsInput } from "@shared/schemas";
import { db, type Conn } from "../db/client";
import { settings } from "../db/schema";
import { logActivity } from "./activity.service";

export type AppSettings = typeof settings.$inferSelect;

export async function getSettings(conn: Conn = db): Promise<AppSettings> {
  const row = await conn.query.settings.findFirst({ where: eq(settings.id, 1) });
  if (row) return row;
  const [created] = await conn.insert(settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await conn.query.settings.findFirst({ where: eq(settings.id, 1) }))!;
}

export function publicConfig(s: AppSettings) {
  return { academyName: s.academyName, timeZone: s.timeZone, dateFormat: s.dateFormat, timeFormat: s.timeFormat, defaultDeadlineDays: s.defaultDeadlineDays };
}

export async function updateSettings(input: SettingsInput, actorId: string) {
  const before = await getSettings();
  const [row] = await db.update(settings).set({ ...input, updatedAt: new Date() }).where(eq(settings.id, 1)).returning();
  await logActivity(db, { actorUserId: actorId, entityType: "settings", entityId: null, action: "updated", summary: "Updated academy settings" });
  const timingChanged =
    before.firstReminderDays !== row.firstReminderDays || before.deadlineReminderHours !== row.deadlineReminderHours || before.sendOverdueNotice !== row.sendOverdueNotice;
  if (timingChanged) {
    const { resyncAllScheduledLessons } = await import("./notifications.service");
    await resyncAllScheduledLessons();
  }
  return row;
}
