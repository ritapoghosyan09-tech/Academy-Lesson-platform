import { and, asc, count, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { InstructorStatus } from "@shared/enums";
import type { InstructorInput } from "@shared/schemas";
import type { InstructorDetail, InstructorSummary } from "@shared/types";
import { db } from "../db/client";
import { instructors, lessons, users } from "../db/schema";
import { AppError, conflict, notFound } from "../lib/errors";
import { escapeLike, paged, paginate } from "../lib/validate";
import { logActivity } from "./activity.service";
import { issueToken } from "./auth.service";
import { listLessons } from "./lessons.service";
import { enqueueAccountEmail, syncInstructorLessons, syncLessonNotifications } from "./notifications.service";
import { listSubmissions } from "./submissions.service";

const summary = {
  id: instructors.id, fullName: instructors.fullName, email: instructors.email, specialization: instructors.specialization, status: instructors.status, createdAt: instructors.createdAt,
  hasPassword: sql<boolean>`${users.passwordHash} is not null`, hasUser: sql<boolean>`exists (select 1 from auth_tokens t where t.user_id = "users"."id" and t.purpose = 'INVITE')`,
  upcomingLessons: sql<number>`(select count(*)::int from lessons l where l.instructor_id = "instructors"."id" and l.status = 'SCHEDULED' and l.starts_at >= now())`,
  pendingSubmissions: sql<number>`(select count(*)::int from topic_submissions s join lessons l on l.id = s.lesson_id where s.instructor_id = "instructors"."id" and l.status = 'SCHEDULED' and s.status in ('PENDING','REVISION_REQUESTED','OVERDUE'))`,
};
type Row = { id: string; fullName: string; email: string; specialization: string | null; status: InstructorStatus; createdAt: Date; hasPassword: boolean; hasUser: boolean; upcomingLessons: number; pendingSubmissions: number };

const toSummary = (r: Row): InstructorSummary => ({
  id: r.id, fullName: r.fullName, email: r.email, specialization: r.specialization, status: r.status, createdAt: r.createdAt.toISOString(),
  account: r.hasPassword ? "ACTIVE" : r.hasUser ? "INVITED" : "NONE", upcomingLessons: r.upcomingLessons, pendingSubmissions: r.pendingSubmissions,
});

export async function listInstructors(f: { q?: string; page?: number; pageSize?: number; status?: InstructorStatus }) {
  const { page, pageSize, offset } = paginate(f.page, f.pageSize);
  const conds: SQL[] = [];
  if (f.q) conds.push(or(ilike(instructors.fullName, escapeLike(f.q)), ilike(instructors.email, escapeLike(f.q)), ilike(instructors.specialization, escapeLike(f.q)))!);
  if (f.status) conds.push(eq(instructors.status, f.status));
  const where = conds.length ? and(...conds) : undefined;
  const [rows, [{ total }]] = await Promise.all([
    db.select(summary).from(instructors).leftJoin(users, eq(users.instructorId, instructors.id)).where(where).orderBy(asc(instructors.fullName)).limit(pageSize).offset(offset),
    db.select({ total: count() }).from(instructors).where(where),
  ]);
  return paged((rows as Row[]).map(toSummary), total, page, pageSize);
}

export async function instructorOptions() {
  return db.select({ id: instructors.id, fullName: instructors.fullName, email: instructors.email, status: instructors.status, specialization: instructors.specialization }).from(instructors).orderBy(asc(instructors.fullName));
}

export async function getInstructor(id: string): Promise<InstructorDetail> {
  const [r] = await db.select({ ...summary, bio: instructors.bio, updatedAt: instructors.updatedAt }).from(instructors).leftJoin(users, eq(users.instructorId, instructors.id)).where(eq(instructors.id, id)).limit(1);
  if (!r) throw notFound("Instructor");
  const [ls, subs] = await Promise.all([listLessons({ instructorId: id, when: "all", sort: "date_desc", pageSize: 100 }), listSubmissions({ instructorId: id, pageSize: 100 })]);
  return { ...toSummary(r as Row), bio: r.bio, updatedAt: r.updatedAt.toISOString(), lessons: ls.items, submissions: subs.items };
}

async function assertEmailFree(email: string, exceptInstructorId?: string) {
  const [i] = await db.select({ id: instructors.id }).from(instructors).where(sql`lower(${instructors.email}) = ${email}`).limit(1);
  if (i && i.id !== exceptInstructorId) throw new AppError(409, "CONFLICT", "Another instructor already uses this email address.", { email: "Another instructor already uses this email address" });
  const [u] = await db.select({ id: users.id, instructorId: users.instructorId }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  if (u && (!exceptInstructorId || u.instructorId !== exceptInstructorId)) throw new AppError(409, "CONFLICT", "This email is already used by another account.", { email: "This email is already used by another account" });
}

export async function createInstructor(input: InstructorInput, actorId: string) {
  await assertEmailFree(input.email);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(instructors).values({ fullName: input.fullName, email: input.email, specialization: input.specialization || null, bio: input.bio || null, status: input.status }).returning({ id: instructors.id });
    const [user] = await tx.insert(users).values({ email: input.email, role: "INSTRUCTOR", instructorId: row.id }).returning();
    let invited = false;
    if (input.sendInvite && input.status === "ACTIVE") {
      const link = await issueToken(tx, user.id, "INVITE");
      await enqueueAccountEmail(tx, { type: "ACCOUNT_INVITE", user, link, actorId });
      invited = true;
    }
    await logActivity(tx, { actorUserId: actorId, entityType: "instructor", entityId: row.id, action: "created", summary: `Added instructor ${input.fullName}${invited ? " and sent an invitation" : ""}` });
    return { id: row.id, invited };
  });
}

export async function updateInstructor(id: string, input: InstructorInput, actorId: string) {
  await assertEmailFree(input.email, id);
  await db.transaction(async (tx) => {
    const before = await tx.query.instructors.findFirst({ where: eq(instructors.id, id) });
    if (!before) throw notFound("Instructor");
    await tx.update(instructors).set({ fullName: input.fullName, email: input.email, specialization: input.specialization || null, bio: input.bio || null, status: input.status, updatedAt: new Date() }).where(eq(instructors.id, id));
    await tx.update(users).set({ email: input.email }).where(eq(users.instructorId, id));
    if (input.status !== "ACTIVE") await tx.execute(sql`delete from sessions where user_id in (select id from users where instructor_id = ${id})`);
    await syncInstructorLessons(tx, id);
    await logActivity(tx, { actorUserId: actorId, entityType: "instructor", entityId: id, action: "updated", summary: `Updated instructor ${input.fullName}${before.status !== input.status ? ` (now ${input.status.toLowerCase()})` : ""}` });
  });
}

/**
 * Safe deletion: their lessons stay (instructor set to empty, scheduled ones go back to Draft so nothing
 * is "scheduled" without an instructor), submission history is kept, pending emails are cancelled
 * and their login account is removed.
 */
export async function deleteInstructor(id: string, actorId: string) {
  return db.transaction(async (tx) => {
    const inst = await tx.query.instructors.findFirst({ where: eq(instructors.id, id) });
    if (!inst) throw notFound("Instructor");
    const affected = await tx.select({ id: lessons.id, status: lessons.status }).from(lessons).where(eq(lessons.instructorId, id));
    const scheduled = affected.filter((l) => l.status === "SCHEDULED").map((l) => l.id);
    if (scheduled.length) await tx.update(lessons).set({ status: "DRAFT", updatedAt: new Date() }).where(inArray(lessons.id, scheduled));
    await tx.execute(sql`update notifications set status = 'CANCELLED', cancel_reason = 'Auto: Instructor was deleted', action_url = null where instructor_id = ${id} and status = 'SCHEDULED'`);
    await tx.delete(instructors).where(eq(instructors.id, id)); // user cascades; lessons/submissions/notifications set null
    for (const l of affected) await syncLessonNotifications(tx, l.id);
    await logActivity(tx, { actorUserId: actorId, entityType: "instructor", entityId: null, action: "deleted", summary: `Deleted instructor ${inst.fullName}${scheduled.length ? ` — ${scheduled.length} scheduled lesson${scheduled.length === 1 ? "" : "s"} moved to Draft` : ""}` });
    return { lessonsUnassigned: affected.length, lessonsMovedToDraft: scheduled.length };
  });
}

/** Issues a fresh invitation link (and emails it). Returns the link so an admin can share it directly. */
export async function inviteInstructor(id: string, actorId: string) {
  return db.transaction(async (tx) => {
    const inst = await tx.query.instructors.findFirst({ where: eq(instructors.id, id) });
    if (!inst) throw notFound("Instructor");
    if (inst.status !== "ACTIVE") throw conflict("Activate this instructor before inviting them.");
    let user = await tx.query.users.findFirst({ where: eq(users.instructorId, id) });
    if (!user) [user] = await tx.insert(users).values({ email: inst.email, role: "INSTRUCTOR", instructorId: id }).returning();
    if (user.passwordHash) throw conflict("This instructor has already activated their account. They can use “Forgot password” on the sign-in page.");
    const link = await issueToken(tx, user.id, "INVITE");
    await enqueueAccountEmail(tx, { type: "ACCOUNT_INVITE", user, link, actorId });
    await logActivity(tx, { actorUserId: actorId, entityType: "instructor", entityId: id, action: "invited", summary: `Sent an account invitation to ${inst.fullName}` });
    return { link };
  });
}


