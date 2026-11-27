import { and, count, eq, gte, ilike, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { LessonStatus } from "@shared/enums";
import type { LessonInput } from "@shared/schemas";
import type { LessonDetail, LessonSummary } from "@shared/types";
import { zonedLocalToUtc } from "@shared/time";
import { db, type Conn } from "../db/client";
import { groups, instructors, lessons, topicSubmissions } from "../db/schema";
import { AppError, conflict, notFound, validationFailed } from "../lib/errors";
import { escapeLike, paged, paginate } from "../lib/validate";
import { logActivity } from "./activity.service";
import { syncLessonNotifications } from "./notifications.service";
import { getSettings } from "./settings.service";
import { ensureSubmission } from "./submissions.service";

const select = {
  id: lessons.id, title: lessons.title, courseName: lessons.courseName, studentGroup: lessons.studentGroup, status: lessons.status,
  startsAt: lessons.startsAt, topicDeadline: lessons.topicDeadline, updatedAt: lessons.updatedAt, description: lessons.description, createdAt: lessons.createdAt,
  groupId: groups.id, groupName: groups.name,
  instructorId: instructors.id, instructorName: instructors.fullName, instructorEmail: instructors.email,
  submissionId: topicSubmissions.id, submissionStatus: topicSubmissions.status,
};

function base(conn: Conn = db) {
  return conn.select(select).from(lessons).leftJoin(groups, eq(groups.id, lessons.groupId)).leftJoin(instructors, eq(instructors.id, lessons.instructorId)).leftJoin(topicSubmissions, eq(topicSubmissions.lessonId, lessons.id));
}
type Row = Awaited<ReturnType<ReturnType<typeof base>["execute"]>>[number];

export function toLessonSummary(r: Row): LessonSummary {
  return {
    id: r.id, title: r.title, courseName: r.courseName, studentGroup: r.studentGroup, status: r.status,
    startsAt: r.startsAt?.toISOString() ?? null, topicDeadline: r.topicDeadline?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString(),
    group: r.groupId ? { id: r.groupId, name: r.groupName! } : null,
    instructor: r.instructorId ? { id: r.instructorId, fullName: r.instructorName!, email: r.instructorEmail! } : null,
    submission: r.submissionId ? { id: r.submissionId, status: r.submissionStatus! } : null,
  };
}

export async function listLessons(f: { q?: string; page?: number; pageSize?: number; status?: LessonStatus; instructorId?: string; groupId?: string; from?: string; to?: string; when?: "upcoming" | "past" | "all"; sort?: "date_asc" | "date_desc" | "updated" }) {
  const s = await getSettings();
  const { page, pageSize, offset } = paginate(f.page, f.pageSize);
  const conds: SQL[] = [];
  if (f.q) conds.push(or(ilike(lessons.title, escapeLike(f.q)), ilike(lessons.courseName, escapeLike(f.q)), ilike(lessons.studentGroup, escapeLike(f.q)), ilike(instructors.fullName, escapeLike(f.q)))!);
  if (f.status) conds.push(eq(lessons.status, f.status));
  if (f.instructorId) conds.push(eq(lessons.instructorId, f.instructorId));
  if (f.groupId) conds.push(eq(lessons.groupId, f.groupId));
  if (f.from) conds.push(gte(lessons.startsAt, zonedLocalToUtc(`${f.from}T00:00`, s.timeZone)));
  if (f.to) conds.push(lt(lessons.startsAt, new Date(zonedLocalToUtc(`${f.to}T00:00`, s.timeZone).getTime() + 86_400_000)));
  // Lessons without a date yet are still being planned, so they count as upcoming.
  if (f.when === "upcoming") conds.push(or(gte(lessons.startsAt, new Date()), isNull(lessons.startsAt))!);
  if (f.when === "past") conds.push(lt(lessons.startsAt, new Date()));
  const where = conds.length ? and(...conds) : undefined;
  const order = f.sort === "updated" ? [sql`${lessons.updatedAt} desc`] : f.sort === "date_desc" || (f.when === "past" && !f.sort) ? [sql`${lessons.startsAt} desc nulls last`, sql`lower(${lessons.title})`] : [sql`${lessons.startsAt} asc nulls last`, sql`lower(${lessons.title})`];
  const [rows, [{ total }]] = await Promise.all([
    base().where(where).orderBy(...order).limit(pageSize).offset(offset),
    db.select({ total: count() }).from(lessons).leftJoin(groups, eq(groups.id, lessons.groupId)).leftJoin(instructors, eq(instructors.id, lessons.instructorId)).where(where),
  ]);
  return paged(rows.map(toLessonSummary), total, page, pageSize);
}

export async function getLesson(id: string): Promise<LessonDetail> {
  const [r] = await base().where(eq(lessons.id, id)).limit(1);
  if (!r) throw notFound("Lesson");
  return { ...toLessonSummary(r), description: r.description, createdAt: r.createdAt.toISOString() };
}

async function resolveInput(input: LessonInput) {
  const s = await getSettings();
  if (input.groupId && !(await db.query.groups.findFirst({ where: eq(groups.id, input.groupId) }))) throw validationFailed({ groupId: "This group no longer exists" });
  if (input.instructorId) {
    const inst = await db.query.instructors.findFirst({ where: eq(instructors.id, input.instructorId) });
    if (!inst) throw validationFailed({ instructorId: "This instructor no longer exists" });
    if (inst.status !== "ACTIVE") throw validationFailed({ instructorId: "This instructor is inactive. Activate them or choose someone else." });
  }
  return {
    title: input.title,
    courseName: input.courseName || null,
    studentGroup: input.studentGroup || null,
    description: input.description || null,
    groupId: input.groupId,
    instructorId: input.instructorId,
    startsAt: input.startsAt ? zonedLocalToUtc(input.startsAt, s.timeZone) : null,
    topicDeadline: input.topicDeadline ? zonedLocalToUtc(input.topicDeadline, s.timeZone) : null,
    status: input.status,
  };
}

/** Turns a duplicate (group, title) into a readable 409. */
async function guardDuplicate<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const c = (e as { cause?: { constraint?: string }; constraint?: string });
    if ((c.cause?.constraint ?? c.constraint) === "lessons_group_title_unique") throw new AppError(409, "CONFLICT", "This group already has a lesson with that name.", { title: "This group already has a lesson with that name" });
    throw e;
  }
}

export async function createLesson(input: LessonInput, actorId: string) {
  const values = await resolveInput(input);
  return guardDuplicate(() => db.transaction(async (tx) => {
    const [row] = await tx.insert(lessons).values(values).returning({ id: lessons.id });
    await ensureSubmission(tx, row.id, actorId);
    await syncLessonNotifications(tx, row.id);
    await logActivity(tx, { actorUserId: actorId, entityType: "lesson", entityId: row.id, action: "created", summary: `Created lesson “${values.title}”${values.status === "SCHEDULED" ? " and scheduled it" : " as a draft"}` });
    return row;
  }));
}

export async function updateLesson(id: string, input: LessonInput, actorId: string) {
  const values = await resolveInput(input);
  await guardDuplicate(() => db.transaction(async (tx) => {
    const before = await tx.query.lessons.findFirst({ where: eq(lessons.id, id) });
    if (!before) throw notFound("Lesson");
    await tx.update(lessons).set({ ...values, updatedAt: new Date() }).where(eq(lessons.id, id));
    await ensureSubmission(tx, id, actorId);
    await syncLessonNotifications(tx, id);
    const changes = [
      before.status !== values.status ? `status → ${values.status.toLowerCase()}` : null,
      before.instructorId !== values.instructorId ? "instructor changed" : null,
      (before.topicDeadline?.getTime() ?? null) !== (values.topicDeadline?.getTime() ?? null) ? "deadline changed" : null,
    ].filter(Boolean);
    await logActivity(tx, { actorUserId: actorId, entityType: "lesson", entityId: id, action: "updated", summary: `Updated lesson “${values.title}”${changes.length ? ` (${changes.join(", ")})` : ""}` });
  }));
}

/**
 * Assigns, changes or removes a lesson's instructor without touching anything else.
 * A scheduled lesson always needs an instructor; for drafts no email is sent until the lesson is scheduled.
 */
export async function assignInstructor(id: string, instructorId: string | null, actorId: string) {
  await db.transaction(async (tx) => {
    const lesson = await tx.query.lessons.findFirst({ where: eq(lessons.id, id) });
    if (!lesson) throw notFound("Lesson");
    let name: string | null = null;
    if (instructorId) {
      const inst = await tx.query.instructors.findFirst({ where: eq(instructors.id, instructorId) });
      if (!inst) throw validationFailed({ instructorId: "This instructor no longer exists" });
      if (inst.status !== "ACTIVE") throw validationFailed({ instructorId: "This instructor is inactive. Activate them or choose someone else." });
      name = inst.fullName;
    } else if (lesson.status === "SCHEDULED") {
      throw conflict("A scheduled lesson needs an instructor. Choose another instructor, or change the lesson to Draft first.");
    }
    if (lesson.instructorId === instructorId) return;
    await tx.update(lessons).set({ instructorId, updatedAt: new Date() }).where(eq(lessons.id, id));
    await ensureSubmission(tx, id, actorId);
    await syncLessonNotifications(tx, id);
    await logActivity(tx, { actorUserId: actorId, entityType: "lesson", entityId: id, action: "assigned", summary: name ? `Assigned ${name} to “${lesson.title}”` : `Removed the instructor from “${lesson.title}”` });
  });
}

/** Deleting a lesson removes its submission and scheduled emails; sent-email history is kept. */
export async function deleteLesson(id: string, actorId: string) {
  await db.transaction(async (tx) => {
    const l = await tx.query.lessons.findFirst({ where: eq(lessons.id, id) });
    if (!l) throw notFound("Lesson");
    await tx.execute(sql`delete from notifications where lesson_id = ${id} and status = 'SCHEDULED'`);
    await tx.delete(lessons).where(eq(lessons.id, id));
    await logActivity(tx, { actorUserId: actorId, entityType: "lesson", entityId: null, action: "deleted", summary: `Deleted lesson “${l.title}”` });
  });
}

export async function upcomingLessons(limit = 8) {
  const rows = await base().where(and(eq(lessons.status, "SCHEDULED"), gte(lessons.startsAt, new Date()))).orderBy(sql`${lessons.startsAt} asc`).limit(limit);
  return rows.map(toLessonSummary);
}

export async function lessonOptions() {
  return db.select({ id: lessons.id, title: lessons.title, startsAt: lessons.startsAt, status: lessons.status }).from(lessons).orderBy(sql`${lessons.startsAt} desc nulls first`, sql`lower(${lessons.title})`).limit(500);
}
