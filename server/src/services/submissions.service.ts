// Topic submissions: lifecycle, review, history.
//
// Lifecycle: PENDING (created when a lesson is scheduled with an instructor) → SUBMITTED (instructor
// or admin) → APPROVED | REVISION_REQUESTED → SUBMITTED again … OVERDUE is set by the scheduler when
// the deadline passes without a submission; submitting late moves it to SUBMITTED.
import { and, asc, count, desc, eq, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { SubmissionStatus } from "@shared/enums";
import type { SubmissionContent } from "@shared/schemas";
import type { SubmissionContentView, SubmissionDetail, SubmissionSummary } from "@shared/types";
import { db, type Conn, type Tx } from "../db/client";
import { instructors, lessons, submissionEvents, submissionLinks, submissionSubtopics, submissionTopics, topicSubmissions, users } from "../db/schema";
import { conflict, forbidden, notFound } from "../lib/errors";
import { escapeLike, paged, paginate } from "../lib/validate";
import { logActivity } from "./activity.service";
import { enqueueReviewEmail, syncLessonNotifications } from "./notifications.service";

type SubRow = typeof topicSubmissions.$inferSelect;

const summarySelect = {
  id: topicSubmissions.id, status: topicSubmissions.status, title: topicSubmissions.title, version: topicSubmissions.version,
  submittedAt: topicSubmissions.submittedAt, reviewedAt: topicSubmissions.reviewedAt, updatedAt: topicSubmissions.updatedAt,
  lessonId: lessons.id, lessonTitle: lessons.title, lessonStartsAt: lessons.startsAt, lessonDeadline: lessons.topicDeadline, lessonStatus: lessons.status,
  instructorId: instructors.id, instructorName: instructors.fullName, instructorEmail: instructors.email,
};
type SummaryRow = { [K in keyof typeof summarySelect]: unknown } & Record<string, unknown>;

function toSummary(r: SummaryRow): SubmissionSummary {
  const d = (v: unknown) => (v ? (v as Date).toISOString() : null);
  return {
    id: r.id as string, status: r.status as SubmissionStatus, title: (r.title as string) ?? null, version: r.version as number,
    submittedAt: d(r.submittedAt), reviewedAt: d(r.reviewedAt), updatedAt: (r.updatedAt as Date).toISOString(),
    lesson: { id: r.lessonId as string, title: r.lessonTitle as string, startsAt: d(r.lessonStartsAt), topicDeadline: d(r.lessonDeadline), status: r.lessonStatus as never },
    instructor: r.instructorId ? { id: r.instructorId as string, fullName: r.instructorName as string, email: r.instructorEmail as string } : null,
  };
}

function baseQuery(conn: Conn = db) {
  return conn.select(summarySelect).from(topicSubmissions).innerJoin(lessons, eq(lessons.id, topicSubmissions.lessonId)).leftJoin(instructors, eq(instructors.id, topicSubmissions.instructorId));
}

export async function listSubmissions(f: { q?: string; page?: number; pageSize?: number; status?: SubmissionStatus; lessonId?: string; instructorId?: string }) {
  const { page, pageSize, offset } = paginate(f.page, f.pageSize);
  const conds: SQL[] = [];
  if (f.status) conds.push(eq(topicSubmissions.status, f.status));
  if (f.lessonId) conds.push(eq(topicSubmissions.lessonId, f.lessonId));
  if (f.instructorId) conds.push(eq(topicSubmissions.instructorId, f.instructorId));
  if (f.q) conds.push(or(ilike(lessons.title, escapeLike(f.q)), ilike(topicSubmissions.title, escapeLike(f.q)), ilike(instructors.fullName, escapeLike(f.q)))!);
  const where = conds.length ? and(...conds) : undefined;
  // Items needing attention first: submitted (to review), overdue, then by deadline.
  const order = [sql`case ${topicSubmissions.status} when 'SUBMITTED' then 0 when 'OVERDUE' then 1 when 'REVISION_REQUESTED' then 2 when 'PENDING' then 3 else 4 end`, asc(lessons.topicDeadline), desc(topicSubmissions.updatedAt)];
  const [rows, [{ total }]] = await Promise.all([
    baseQuery().where(where).orderBy(...order).limit(pageSize).offset(offset),
    db.select({ total: count() }).from(topicSubmissions).innerJoin(lessons, eq(lessons.id, topicSubmissions.lessonId)).leftJoin(instructors, eq(instructors.id, topicSubmissions.instructorId)).where(where),
  ]);
  return paged(rows.map((r) => toSummary(r as SummaryRow)), total, page, pageSize);
}

export async function statusCounts() {
  const rows = await db.select({ status: topicSubmissions.status, n: count() }).from(topicSubmissions).innerJoin(lessons, eq(lessons.id, topicSubmissions.lessonId)).where(inArray(lessons.status, ["SCHEDULED", "COMPLETED"])).groupBy(topicSubmissions.status);
  const out = { PENDING: 0, SUBMITTED: 0, APPROVED: 0, REVISION_REQUESTED: 0, OVERDUE: 0 } as Record<SubmissionStatus, number>;
  for (const r of rows) out[r.status] = r.n;
  return out;
}

async function contentOf(conn: Conn, sub: SubRow): Promise<SubmissionContentView> {
  const topics = await conn.query.submissionTopics.findMany({ where: eq(submissionTopics.submissionId, sub.id), orderBy: [asc(submissionTopics.position)], with: { subtopics: { orderBy: [asc(submissionSubtopics.position)] } } });
  const links = await conn.query.submissionLinks.findMany({ where: eq(submissionLinks.submissionId, sub.id), orderBy: [asc(submissionLinks.position)] });
  return {
    title: sub.title ?? "", description: sub.description ?? "", notes: sub.notes ?? "",
    topics: topics.map((t) => ({ title: t.title, details: t.details ?? "", subtopics: t.subtopics.map((s) => ({ title: s.title, details: s.details ?? "" })) })),
    links: links.map((l) => ({ label: l.label ?? "", url: l.url })),
  };
}

export async function getSubmission(id: string, conn: Conn = db): Promise<SubmissionDetail> {
  const [row] = await baseQuery(conn).where(eq(topicSubmissions.id, id)).limit(1);
  if (!row) throw notFound("Topic submission");
  const sub = (await conn.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, id) }))!;
  const content = await contentOf(conn, sub);
  const events = await conn
    .select({ id: submissionEvents.id, type: submissionEvents.type, comment: submissionEvents.comment, version: submissionEvents.version, snapshot: submissionEvents.snapshot, createdAt: submissionEvents.createdAt, adminName: users.name, instructorName: instructors.fullName })
    .from(submissionEvents)
    .leftJoin(users, eq(users.id, submissionEvents.actorUserId))
    .leftJoin(instructors, eq(instructors.id, users.instructorId))
    .where(eq(submissionEvents.submissionId, id))
    .orderBy(desc(submissionEvents.createdAt));
  return {
    ...toSummary(row as SummaryRow),
    description: sub.description, notes: sub.notes, reviewComment: sub.reviewComment, topics: content.topics, links: content.links,
    events: events.map((e) => ({ id: e.id, type: e.type, comment: e.comment, version: e.version, snapshot: e.snapshot ?? null, actorName: e.instructorName ?? e.adminName ?? null, createdAt: e.createdAt.toISOString() })),
  };
}

async function writeContent(tx: Tx, submissionId: string, c: SubmissionContent) {
  await tx.delete(submissionTopics).where(eq(submissionTopics.submissionId, submissionId));
  await tx.delete(submissionLinks).where(eq(submissionLinks.submissionId, submissionId));
  for (const [i, t] of c.topics.entries()) {
    const [row] = await tx.insert(submissionTopics).values({ submissionId, position: i, title: t.title, details: t.details || null }).returning({ id: submissionTopics.id });
    if (t.subtopics.length) await tx.insert(submissionSubtopics).values(t.subtopics.map((s, j) => ({ topicId: row.id, position: j, title: s.title, details: s.details || null })));
  }
  if (c.links.length) await tx.insert(submissionLinks).values(c.links.map((l, i) => ({ submissionId, position: i, label: l.label || null, url: l.url })));
}

const snapshotOf = (c: SubmissionContent, submittedAt: Date): SubmissionContentView & { submittedAt: string } => ({
  title: c.title, description: c.description, notes: c.notes, topics: c.topics.map((t) => ({ title: t.title, details: t.details, subtopics: t.subtopics.map((s) => ({ title: s.title, details: s.details })) })), links: c.links.map((l) => ({ label: l.label, url: l.url })), submittedAt: submittedAt.toISOString(),
});

/** Shared by the instructor portal and the admin "record on behalf" action. */
async function submitContent(tx: Tx, sub: SubRow, c: SubmissionContent, actorId: string, opts: { byAdmin: boolean }) {
  const now = new Date();
  const version = sub.version + 1;
  const type = sub.version > 0 ? "RESUBMITTED" : "SUBMITTED";
  await tx.update(topicSubmissions).set({ title: c.title, description: c.description, notes: c.notes || null, status: "SUBMITTED", version, submittedAt: now, updatedAt: now }).where(eq(topicSubmissions.id, sub.id));
  await writeContent(tx, sub.id, c);
  await tx.insert(submissionEvents).values({ submissionId: sub.id, type, actorUserId: actorId, version, snapshot: snapshotOf(c, now), comment: opts.byAdmin ? "Recorded by an administrator" : null });
  await syncLessonNotifications(tx, sub.lessonId);
  const lesson = await tx.query.lessons.findFirst({ where: eq(lessons.id, sub.lessonId) });
  await logActivity(tx, { actorUserId: actorId, entityType: "submission", entityId: sub.id, action: type.toLowerCase(), summary: `${opts.byAdmin ? "Recorded" : type === "RESUBMITTED" ? "Resubmitted" : "Submitted"} topic “${c.title}” for ${lesson?.title ?? "a lesson"}` });
}

// ---------- admin ----------

export async function adminRecordSubmission(lessonId: string, c: SubmissionContent, actorId: string) {
  return db.transaction(async (tx) => {
    const lesson = await tx.query.lessons.findFirst({ where: eq(lessons.id, lessonId), with: { submission: true } });
    if (!lesson) throw notFound("Lesson");
    if (!lesson.submission) throw conflict("Schedule this lesson with an instructor first — submissions are created when a lesson is scheduled.", { lessonId: "This lesson isn’t scheduled with an instructor yet" });
    if (lesson.submission.status === "APPROVED") throw conflict("This lesson’s topic is already approved. Request a revision first to change it.");
    await submitContent(tx, lesson.submission, c, actorId, { byAdmin: true });
    return { id: lesson.submission.id };
  });
}

export async function adminEditSubmission(id: string, c: SubmissionContent, actorId: string) {
  await db.transaction(async (tx) => {
    const sub = await tx.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, id) });
    if (!sub) throw notFound("Topic submission");
    if (sub.status === "PENDING" || sub.status === "OVERDUE") throw conflict("Nothing has been submitted yet. Use “Record submission” instead.");
    await tx.update(topicSubmissions).set({ title: c.title, description: c.description, notes: c.notes || null, updatedAt: new Date() }).where(eq(topicSubmissions.id, id));
    await writeContent(tx, id, c);
    await tx.insert(submissionEvents).values({ submissionId: id, type: "EDITED_BY_ADMIN", actorUserId: actorId, version: sub.version, snapshot: snapshotOf(c, sub.submittedAt ?? new Date()) });
    await logActivity(tx, { actorUserId: actorId, entityType: "submission", entityId: id, action: "edited", summary: `Edited the submitted topic “${c.title}”` });
  });
}

export async function approveSubmission(id: string, comment: string, actorId: string) {
  await db.transaction(async (tx) => {
    const sub = await tx.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, id), with: { lesson: true } });
    if (!sub) throw notFound("Topic submission");
    if (sub.status !== "SUBMITTED") throw conflict(`Only submitted topics can be approved (this one is ${sub.status.toLowerCase().replace("_", " ")}).`);
    await tx.update(topicSubmissions).set({ status: "APPROVED", reviewedAt: new Date(), reviewComment: comment || null, updatedAt: new Date() }).where(eq(topicSubmissions.id, id));
    const [ev] = await tx.insert(submissionEvents).values({ submissionId: id, type: "APPROVED", actorUserId: actorId, version: sub.version, comment: comment || null }).returning({ id: submissionEvents.id });
    await enqueueReviewEmail(tx, { type: "TOPIC_APPROVED", submissionId: id, version: sub.version, reviewEventId: ev.id, actorId });
    await syncLessonNotifications(tx, sub.lessonId);
    await logActivity(tx, { actorUserId: actorId, entityType: "submission", entityId: id, action: "approved", summary: `Approved topic “${sub.title}” for ${sub.lesson.title}` });
  });
}

export async function requestRevision(id: string, comment: string, actorId: string) {
  await db.transaction(async (tx) => {
    const sub = await tx.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, id), with: { lesson: true } });
    if (!sub) throw notFound("Topic submission");
    if (sub.status !== "SUBMITTED" && sub.status !== "APPROVED") throw conflict("Revisions can only be requested for submitted or approved topics.");
    const deadlinePassed = sub.lesson.topicDeadline ? sub.lesson.topicDeadline < new Date() : false;
    await tx.update(topicSubmissions).set({ status: "REVISION_REQUESTED", reviewedAt: new Date(), reviewComment: comment, updatedAt: new Date() }).where(eq(topicSubmissions.id, id));
    const [ev] = await tx.insert(submissionEvents).values({ submissionId: id, type: "REVISION_REQUESTED", actorUserId: actorId, version: sub.version, comment }).returning({ id: submissionEvents.id });
    await enqueueReviewEmail(tx, { type: "REVISION_REQUESTED", submissionId: id, version: sub.version, reviewEventId: ev.id, actorId });
    await syncLessonNotifications(tx, sub.lessonId);
    await logActivity(tx, { actorUserId: actorId, entityType: "submission", entityId: id, action: "revision_requested", summary: `Requested a revision of “${sub.title}” for ${sub.lesson.title}${deadlinePassed ? " (deadline already passed)" : ""}` });
  });
}

/** Deletes the submission and its history. If the lesson is still scheduled, a fresh pending one is created. */
export async function deleteSubmission(id: string, actorId: string) {
  await db.transaction(async (tx) => {
    const sub = await tx.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, id), with: { lesson: true } });
    if (!sub) throw notFound("Topic submission");
    await tx.delete(topicSubmissions).where(eq(topicSubmissions.id, id));
    await logActivity(tx, { actorUserId: actorId, entityType: "submission", entityId: null, action: "deleted", summary: `Deleted the topic submission for ${sub.lesson.title}${sub.title ? ` (“${sub.title}”)` : ""}` });
    await ensureSubmission(tx, sub.lessonId, actorId);
    await syncLessonNotifications(tx, sub.lessonId);
  });
}

// ---------- lesson ↔ submission ----------

/** Creates / reassigns the lesson's submission so it always matches the scheduled instructor. */
export async function ensureSubmission(tx: Tx, lessonId: string, actorId: string | null) {
  const lesson = await tx.query.lessons.findFirst({ where: eq(lessons.id, lessonId), with: { submission: true } });
  if (!lesson || lesson.status !== "SCHEDULED" || !lesson.instructorId) return;
  const sub = lesson.submission;
  const overdue = lesson.topicDeadline ? lesson.topicDeadline < new Date() : false;
  if (!sub) {
    const [row] = await tx.insert(topicSubmissions).values({ lessonId, instructorId: lesson.instructorId, status: overdue ? "OVERDUE" : "PENDING" }).returning({ id: topicSubmissions.id });
    await tx.insert(submissionEvents).values({ submissionId: row.id, type: "CREATED", actorUserId: actorId, comment: "Waiting for the instructor’s topic" });
    return;
  }
  if (sub.instructorId !== lesson.instructorId) {
    // New instructor starts from a clean slate; the previous history stays visible.
    await tx.update(topicSubmissions).set({ instructorId: lesson.instructorId, status: overdue ? "OVERDUE" : "PENDING", title: null, description: null, notes: null, reviewComment: null, reviewedAt: null, submittedAt: null, updatedAt: new Date() }).where(eq(topicSubmissions.id, sub.id));
    await writeContent(tx, sub.id, { title: "", description: "", notes: "", topics: [], links: [] });
    await tx.insert(submissionEvents).values({ submissionId: sub.id, type: "REASSIGNED", actorUserId: actorId, version: sub.version, comment: "Lesson was assigned to a different instructor" });
    return;
  }
  // Deadline moved into the future: an overdue submission is waiting again.
  if (sub.status === "OVERDUE" && !overdue) {
    await tx.update(topicSubmissions).set({ status: sub.version > 0 ? "REVISION_REQUESTED" : "PENDING", updatedAt: new Date() }).where(eq(topicSubmissions.id, sub.id));
  }
  if ((sub.status === "PENDING" || sub.status === "REVISION_REQUESTED") && overdue) {
    await tx.update(topicSubmissions).set({ status: "OVERDUE", updatedAt: new Date() }).where(eq(topicSubmissions.id, sub.id));
    await tx.insert(submissionEvents).values({ submissionId: sub.id, type: "MARKED_OVERDUE", version: sub.version, comment: "Deadline passed without a submission" });
  }
}

/** Scheduler step: marks submissions whose deadline has passed. */
export async function markOverdue() {
  const due = await db
    .select({ id: topicSubmissions.id, version: topicSubmissions.version, title: lessons.title })
    .from(topicSubmissions)
    .innerJoin(lessons, eq(lessons.id, topicSubmissions.lessonId))
    .where(and(eq(lessons.status, "SCHEDULED"), lt(lessons.topicDeadline, new Date()), inArray(topicSubmissions.status, ["PENDING", "REVISION_REQUESTED"])));
  for (const d of due) {
    await db.transaction(async (tx) => {
      const [u] = await tx.update(topicSubmissions).set({ status: "OVERDUE", updatedAt: new Date() }).where(and(eq(topicSubmissions.id, d.id), inArray(topicSubmissions.status, ["PENDING", "REVISION_REQUESTED"]))).returning({ id: topicSubmissions.id });
      if (!u) return;
      await tx.insert(submissionEvents).values({ submissionId: d.id, type: "MARKED_OVERDUE", version: d.version, comment: "Deadline passed without a submission" });
      await logActivity(tx, { actorUserId: null, entityType: "submission", entityId: d.id, action: "overdue", summary: `Topic for ${d.title} is overdue` });
    });
  }
  return due.length;
}

// ---------- instructor portal ----------

export async function portalLessons(instructorId: string) {
  const rows = await db.query.lessons.findMany({
    where: and(eq(lessons.instructorId, instructorId), inArray(lessons.status, ["SCHEDULED", "COMPLETED"])),
    with: { submission: true },
    orderBy: [desc(sql`coalesce(${lessons.startsAt} >= now(), true)`), sql`${lessons.startsAt} asc nulls last`],
  });
  return rows.map((l) => ({
    id: l.id, title: l.title, courseName: l.courseName, studentGroup: l.studentGroup, status: l.status, description: l.description,
    startsAt: l.startsAt?.toISOString() ?? null, topicDeadline: l.topicDeadline?.toISOString() ?? null, updatedAt: l.updatedAt.toISOString(), group: null, instructor: null,
    submission: l.submission && l.submission.instructorId === instructorId ? { id: l.submission.id, status: l.submission.status } : null,
  }));
}

export async function portalLessonDetail(instructorId: string, lessonId: string) {
  const l = await db.query.lessons.findFirst({ where: eq(lessons.id, lessonId), with: { submission: true } });
  if (!l || l.instructorId !== instructorId || !["SCHEDULED", "COMPLETED"].includes(l.status)) throw notFound("Lesson");
  const sub = l.submission && l.submission.instructorId === instructorId ? await getSubmission(l.submission.id) : null;
  const lesson = { id: l.id, title: l.title, courseName: l.courseName, studentGroup: l.studentGroup, status: l.status, description: l.description, startsAt: l.startsAt?.toISOString() ?? null, topicDeadline: l.topicDeadline?.toISOString() ?? null, updatedAt: l.updatedAt.toISOString(), createdAt: l.createdAt.toISOString(), group: null, instructor: null, submission: sub ? { id: sub.id, status: sub.status } : null };
  // Instructors see review comments and their own versions, not admin-internal events.
  if (sub) sub.events = sub.events.filter((e) => e.type !== "EDITED_BY_ADMIN");
  return { lesson, submission: sub, canEdit: Boolean(sub && l.status === "SCHEDULED" && sub.status !== "APPROVED") };
}

export async function portalSubmit(instructorId: string, userId: string, lessonId: string, c: SubmissionContent) {
  await db.transaction(async (tx) => {
    const l = await tx.query.lessons.findFirst({ where: eq(lessons.id, lessonId), with: { submission: true } });
    if (!l || l.instructorId !== instructorId) throw notFound("Lesson");
    const sub = l.submission;
    if (!sub || sub.instructorId !== instructorId) throw forbidden("This lesson isn’t waiting for a topic from you.");
    if (l.status !== "SCHEDULED") throw conflict(`This lesson is ${l.status.toLowerCase()}; topics can no longer be changed.`);
    if (sub.status === "APPROVED") throw conflict("Your topic is already approved. Contact the academy if it needs to change.");
    await submitContent(tx, sub, c, userId, { byAdmin: false });
  });
}
