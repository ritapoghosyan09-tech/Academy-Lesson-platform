import { asc, eq, sql } from "drizzle-orm";
import type { GroupInput } from "@shared/schemas";
import type { GroupDetail, GroupSummary } from "@shared/types";
import { db } from "../db/client";
import { groups } from "../db/schema";
import { AppError, notFound } from "../lib/errors";
import { logActivity } from "./activity.service";
import { listLessons } from "./lessons.service";

const summary = {
  id: groups.id, name: groups.name, description: groups.description, createdAt: groups.createdAt, updatedAt: groups.updatedAt,
  lessonCount: sql<number>`(select count(*)::int from lessons l where l.group_id = "groups"."id")`,
  assignedCount: sql<number>`(select count(*)::int from lessons l where l.group_id = "groups"."id" and l.instructor_id is not null)`,
};
type Row = { id: string; name: string; description: string | null; createdAt: Date; updatedAt: Date; lessonCount: number; assignedCount: number };
const toSummary = (r: Row): GroupSummary => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() });

const duplicate = () => new AppError(409, "CONFLICT", "A group with this name already exists.", { name: "A group with this name already exists" });
const isDuplicate = (e: unknown) => {
  const c = e as { cause?: { constraint?: string }; constraint?: string };
  return (c.cause?.constraint ?? c.constraint) === "groups_name_unique";
};

export async function listGroups(): Promise<GroupSummary[]> {
  const rows = await db.select(summary).from(groups).orderBy(asc(sql`lower(${groups.name})`));
  return (rows as Row[]).map(toSummary);
}

export async function groupOptions() {
  return db.select({ id: groups.id, name: groups.name }).from(groups).orderBy(asc(sql`lower(${groups.name})`));
}

export async function getGroup(id: string): Promise<GroupDetail> {
  const [r] = await db.select(summary).from(groups).where(eq(groups.id, id)).limit(1);
  if (!r) throw notFound("Group");
  const ls = await listLessons({ groupId: id, when: "all", sort: "date_asc", pageSize: 100 });
  return { ...toSummary(r as Row), lessons: ls.items };
}

export async function createGroup(input: GroupInput, actorId: string) {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.insert(groups).values({ name: input.name, description: input.description || null }).returning({ id: groups.id });
      await logActivity(tx, { actorUserId: actorId, entityType: "group", entityId: row.id, action: "created", summary: `Created group “${input.name}”` });
      return row;
    });
  } catch (e) {
    if (isDuplicate(e)) throw duplicate();
    throw e;
  }
}

export async function updateGroup(id: string, input: GroupInput, actorId: string) {
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.update(groups).set({ name: input.name, description: input.description || null, updatedAt: new Date() }).where(eq(groups.id, id)).returning({ id: groups.id });
      if (!row) throw notFound("Group");
      await logActivity(tx, { actorUserId: actorId, entityType: "group", entityId: id, action: "updated", summary: `Updated group “${input.name}”` });
    });
  } catch (e) {
    if (isDuplicate(e)) throw duplicate();
    throw e;
  }
}

/** Deleting a group keeps its lessons; they simply no longer belong to a group. */
export async function deleteGroup(id: string, actorId: string) {
  return db.transaction(async (tx) => {
    const g = await tx.query.groups.findFirst({ where: eq(groups.id, id) });
    if (!g) throw notFound("Group");
    const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from lessons where group_id = ${id}`)).rows;
    await tx.delete(groups).where(eq(groups.id, id));
    await logActivity(tx, { actorUserId: actorId, entityType: "group", entityId: null, action: "deleted", summary: `Deleted group “${g.name}”${n ? ` (${n} lesson${n === 1 ? "" : "s"} kept without a group)` : ""}` });
    return { lessonsUngrouped: n };
  });
}
