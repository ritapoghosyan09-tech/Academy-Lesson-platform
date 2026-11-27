import { desc, eq } from "drizzle-orm";
import { db, type Conn } from "../db/client";
import { activityLog, instructors, users } from "../db/schema";

export async function logActivity(conn: Conn, e: { actorUserId: string | null; entityType: string; entityId: string | null; action: string; summary: string }) {
  await conn.insert(activityLog).values(e);
}

export async function recentActivity(limit = 10) {
  const rows = await db
    .select({ id: activityLog.id, action: activityLog.action, entityType: activityLog.entityType, entityId: activityLog.entityId, summary: activityLog.summary, createdAt: activityLog.createdAt, adminName: users.name, instructorName: instructors.fullName })
    .from(activityLog)
    .leftJoin(users, eq(users.id, activityLog.actorUserId))
    .leftJoin(instructors, eq(instructors.id, users.instructorId))
    .orderBy(desc(activityLog.createdAt))
    .limit(limit);
  return rows.map(({ adminName, instructorName, ...r }) => ({ ...r, actorName: instructorName ?? adminName ?? null, createdAt: r.createdAt.toISOString() }));
}
