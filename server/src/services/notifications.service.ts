// Notifications: scheduling, de-duplication, admin management and delivery.
//
// Every email is a row in `notifications`. Reminder rows are derived from the lesson's topic deadline
// and the reminder settings, and are re-synced whenever a lesson, submission, instructor or the
// settings change. A unique `dedupe_key` per (kind, submission, deadline, instructor) guarantees a
// reminder is never created twice. The scheduler claims due rows with FOR UPDATE SKIP LOCKED, so
// several server instances never send the same email.
import { and, asc, count, desc, eq, inArray, isNull, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { zonedLocalToUtc } from "@shared/time";
import { db, type Conn } from "../db/client";
import { instructors, lessons, notifications, topicSubmissions, users } from "../db/schema";
import { conflict, notFound, validationFailed } from "../lib/errors";
import { paged, paginate } from "../lib/validate";
import { logActivity } from "./activity.service";
import { redactSecrets, renderEmail } from "./email/templates";
import { emailStatus, sendEmail } from "./email/mailer";
import { getSettings, type AppSettings } from "./settings.service";

const REMINDER_TYPES = ["FIRST_REMINDER", "DEADLINE_REMINDER", "OVERDUE_NOTICE"] as const;
const LESSON_TYPES = [...REMINDER_TYPES, "LESSON_ASSIGNED"] as const;
const AUTO = "Auto: ";
export const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MIN = [5, 30];

type Row = typeof notifications.$inferSelect;

// ---------- enqueue helpers ----------

async function insertNotification(conn: Conn, v: typeof notifications.$inferInsert) {
  const [row] = await conn.insert(notifications).values(v).onConflictDoNothing({ target: notifications.dedupeKey }).returning({ id: notifications.id });
  if (row) kickScheduler();
  return row ?? null;
}

export async function enqueueAccountEmail(conn: Conn, o: { type: "ACCOUNT_INVITE" | "PASSWORD_RESET"; user: { id: string; email: string; name: string | null; instructorId: string | null }; link: string; actorId?: string | null }) {
  let name = o.user.name ?? o.user.email;
  if (o.user.instructorId) {
    const inst = await conn.query.instructors.findFirst({ where: eq(instructors.id, o.user.instructorId) });
    if (inst) name = inst.fullName;
  }
  // Older unsent links of the same kind are superseded.
  await conn
    .update(notifications)
    .set({ status: "CANCELLED", cancelReason: AUTO + "Replaced by a newer link", actionUrl: null })
    .where(and(eq(notifications.userId, o.user.id), eq(notifications.type, o.type), eq(notifications.status, "SCHEDULED")));
  return insertNotification(conn, {
    type: o.type,
    userId: o.user.id,
    instructorId: o.user.instructorId,
    recipientName: name,
    recipientEmail: o.user.email,
    actionUrl: o.link,
    scheduledFor: new Date(),
    createdByUserId: o.actorId ?? null,
  });
}

export async function enqueueReviewEmail(conn: Conn, o: { type: "TOPIC_APPROVED" | "REVISION_REQUESTED"; submissionId: string; version: number; reviewEventId: string; actorId: string }) {
  const s = await getSettings(conn);
  if (!s.notifyOnReview) return null;
  const sub = await conn.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, o.submissionId), with: { instructor: true } });
  if (!sub?.instructor) return null;
  return insertNotification(conn, {
    type: o.type,
    instructorId: sub.instructor.id,
    lessonId: sub.lessonId,
    submissionId: sub.id,
    recipientName: sub.instructor.fullName,
    recipientEmail: sub.instructor.email,
    scheduledFor: new Date(),
    dedupeKey: `${o.type}:${o.reviewEventId}`,
    createdByUserId: o.actorId,
  });
}

// ---------- reminder sync ----------

/**
 * Brings a lesson's assignment email and reminders in line with its current state.
 * Safe to call repeatedly; never creates duplicates.
 */
export async function syncLessonNotifications(conn: Conn, lessonId: string, settingsArg?: AppSettings) {
  const s = settingsArg ?? (await getSettings(conn));
  const lesson = await conn.query.lessons.findFirst({ where: eq(lessons.id, lessonId), with: { instructor: true, submission: true } });
  if (!lesson) return;
  const sub = lesson.submission;
  const inst = lesson.instructor;
  const now = new Date();

  const cancelWhere = (reason: string, extra?: SQL) =>
    conn
      .update(notifications)
      .set({ status: "CANCELLED", cancelReason: AUTO + reason })
      .where(and(eq(notifications.lessonId, lessonId), eq(notifications.status, "SCHEDULED"), inArray(notifications.type, [...LESSON_TYPES]), extra));

  if (lesson.status !== "SCHEDULED" || !inst || inst.status !== "ACTIVE" || !sub) {
    const reason = lesson.status !== "SCHEDULED" ? `Lesson is ${lesson.status.toLowerCase()}` : !inst ? "Lesson has no instructor" : inst.status !== "ACTIVE" ? "Instructor is inactive" : "No submission";
    await cancelWhere(reason);
    return;
  }

  // Anything addressed to a previous instructor of this lesson is obsolete.
  await cancelWhere("Lesson was reassigned", or(isNull(notifications.instructorId), ne(notifications.instructorId, inst.id)));

  const base = { instructorId: inst.id, lessonId, submissionId: sub.id, recipientName: inst.fullName, recipientEmail: inst.email };
  // Keep recipient details current for anything still waiting.
  await conn.update(notifications).set({ recipientName: inst.fullName, recipientEmail: inst.email }).where(and(eq(notifications.lessonId, lessonId), eq(notifications.status, "SCHEDULED"), eq(notifications.instructorId, inst.id)));

  if (s.notifyOnAssignment) {
    await insertNotification(conn, { ...base, type: "LESSON_ASSIGNED", scheduledFor: now, dedupeKey: `LESSON_ASSIGNED:${lessonId}:${inst.id}` });
  }

  const deadline = lesson.topicDeadline;
  const awaiting = sub.status === "PENDING" || sub.status === "REVISION_REQUESTED" || sub.status === "OVERDUE";
  if (!deadline || !awaiting) {
    await cancelWhere(!deadline ? "No topic deadline" : "Topic was submitted", inArray(notifications.type, [...REMINDER_TYPES]));
    return;
  }

  const dl = deadline.getTime();
  const plan: { type: (typeof REMINDER_TYPES)[number]; at: Date }[] = [
    { type: "FIRST_REMINDER", at: new Date(dl - s.firstReminderDays * 86_400_000) },
    { type: "DEADLINE_REMINDER", at: new Date(dl - s.deadlineReminderHours * 3_600_000) },
  ];
  if (s.sendOverdueNotice) plan.push({ type: "OVERDUE_NOTICE", at: new Date(dl) });
  const keyFor = (t: string) => `${t}:${sub.id}:${dl}:${inst.id}`;
  const validKeys = plan.map((p) => keyFor(p.type));

  // Reminders built for another deadline (or a type that's now off) are obsolete.
  await cancelWhere("Deadline or reminder settings changed", and(inArray(notifications.type, [...REMINDER_TYPES]), or(isNull(notifications.dedupeKey), notInArray(notifications.dedupeKey, validKeys))));

  for (const p of plan) {
    const key = keyFor(p.type);
    const existing = await conn.query.notifications.findFirst({ where: eq(notifications.dedupeKey, key) });
    // The overdue notice is due at the deadline itself; the others are skipped once their moment has passed.
    const stillUseful = p.type === "OVERDUE_NOTICE" ? true : p.at > now;
    if (!existing) {
      if (stillUseful) await insertNotification(conn, { ...base, type: p.type, scheduledFor: p.at, dedupeKey: key });
      continue;
    }
    if (existing.status === "SCHEDULED" && !existing.pinned && existing.scheduledFor.getTime() !== p.at.getTime()) {
      if (stillUseful) await conn.update(notifications).set({ scheduledFor: p.at }).where(eq(notifications.id, existing.id));
      else await conn.update(notifications).set({ status: "CANCELLED", cancelReason: AUTO + "Reminder time has passed" }).where(eq(notifications.id, existing.id));
    }
    // Reminders the system cancelled (e.g. topic submitted, then revision requested) come back if still in time.
    if (existing.status === "CANCELLED" && existing.cancelReason?.startsWith(AUTO) && (existing.pinned ? existing.scheduledFor > now : stillUseful)) {
      await conn.update(notifications).set({ status: "SCHEDULED", cancelReason: null, scheduledFor: existing.pinned ? existing.scheduledFor : p.type === "OVERDUE_NOTICE" ? new Date(Math.max(dl, now.getTime())) : p.at }).where(eq(notifications.id, existing.id));
      kickScheduler();
    }
  }
}

export async function syncInstructorLessons(conn: Conn, instructorId: string) {
  const rows = await conn.select({ id: lessons.id }).from(lessons).where(eq(lessons.instructorId, instructorId));
  for (const r of rows) await syncLessonNotifications(conn, r.id);
  // Account / custom emails to an inactive instructor are held back too.
  const inst = await conn.query.instructors.findFirst({ where: eq(instructors.id, instructorId) });
  if (inst && inst.status !== "ACTIVE") {
    await conn.update(notifications).set({ status: "CANCELLED", cancelReason: AUTO + "Instructor is inactive" }).where(and(eq(notifications.instructorId, instructorId), eq(notifications.status, "SCHEDULED")));
  }
}

export async function resyncAllScheduledLessons() {
  const s = await getSettings();
  const rows = await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.status, "SCHEDULED"));
  for (const r of rows) await db.transaction((tx) => syncLessonNotifications(tx, r.id, s));
}

// ---------- admin queries & actions ----------

function itemFromRow(r: Row & { lesson?: { id: string; title: string } | null; instructor?: { id: string; fullName: string } | null }) {
  return {
    id: r.id, type: r.type, status: r.status, recipientName: r.recipientName, recipientEmail: r.recipientEmail, subject: r.subject,
    scheduledFor: r.scheduledFor.toISOString(), sentAt: r.sentAt?.toISOString() ?? null, attempts: r.attempts, lastError: r.lastError, cancelReason: r.cancelReason,
    createdAt: r.createdAt.toISOString(), customMessage: r.customMessage,
    lesson: r.lesson ? { id: r.lesson.id, title: r.lesson.title } : null,
    instructor: r.instructor ? { id: r.instructor.id, fullName: r.instructor.fullName } : null,
  };
}

export async function listNotifications(f: { page?: number; pageSize?: number; status?: Row["status"]; type?: Row["type"]; instructorId?: string; lessonId?: string; view?: "scheduled" | "history" | "all" }) {
  const { page, pageSize, offset } = paginate(f.page, f.pageSize);
  const conds: SQL[] = [];
  if (f.view === "scheduled") conds.push(inArray(notifications.status, ["SCHEDULED", "SENDING"]));
  if (f.view === "history") conds.push(inArray(notifications.status, ["SENT", "LOGGED", "FAILED", "CANCELLED"]));
  if (f.status) conds.push(eq(notifications.status, f.status));
  if (f.type) conds.push(eq(notifications.type, f.type));
  if (f.instructorId) conds.push(eq(notifications.instructorId, f.instructorId));
  if (f.lessonId) conds.push(eq(notifications.lessonId, f.lessonId));
  const where = conds.length ? and(...conds) : undefined;
  const scheduledView = f.view === "scheduled";
  const [items, [{ total }]] = await Promise.all([
    db.query.notifications.findMany({
      where,
      with: { lesson: { columns: { id: true, title: true } }, instructor: { columns: { id: true, fullName: true } } },
      orderBy: scheduledView ? [asc(notifications.scheduledFor)] : [desc(sql`coalesce(${notifications.sentAt}, ${notifications.updatedAt})`)],
      limit: pageSize,
      offset,
    }),
    db.select({ total: count() }).from(notifications).where(where),
  ]);
  return paged(items.map(itemFromRow), total, page, pageSize);
}

export async function notificationCounts() {
  const rows = await db.select({ status: notifications.status, n: count() }).from(notifications).groupBy(notifications.status);
  const out = { SCHEDULED: 0, SENDING: 0, SENT: 0, LOGGED: 0, FAILED: 0, CANCELLED: 0 } as Record<Row["status"], number>;
  for (const r of rows) out[r.status] = r.n;
  return out;
}

async function getRow(id: string) {
  const r = await db.query.notifications.findFirst({ where: eq(notifications.id, id), with: { lesson: { columns: { id: true, title: true } }, instructor: { columns: { id: true, fullName: true } } } });
  if (!r) throw notFound("Notification");
  return r;
}

export async function getNotification(id: string) {
  const r = await getRow(id);
  return { ...itemFromRow(r), preview: await previewNotification(r) };
}

async function contextFor(conn: Conn, r: Row, s: AppSettings) {
  const lesson = r.lessonId ? await conn.query.lessons.findFirst({ where: eq(lessons.id, r.lessonId) }) : null;
  const sub = r.submissionId ? await conn.query.topicSubmissions.findFirst({ where: eq(topicSubmissions.id, r.submissionId) }) : null;
  return renderEmail({
    type: r.type, settings: s, recipientName: r.recipientName, lesson: lesson ?? null,
    submission: sub ? { title: sub.title, reviewComment: sub.reviewComment, version: sub.version } : null,
    customSubject: r.type === "CUSTOM" ? r.subject : null, customMessage: r.customMessage, actionUrl: r.actionUrl,
  });
}

async function previewNotification(r: Row) {
  const s = await getSettings();
  const from = emailStatus().from ?? `${s.academyName} (not configured)`;
  if (r.status === "SENT" || r.status === "LOGGED" || (r.bodyText && r.status !== "SCHEDULED")) {
    return { to: `${r.recipientName} <${r.recipientEmail}>`, from, replyTo: s.academyEmail || null, subject: r.subject ?? "", text: r.bodyText ?? "" };
  }
  const e = await contextFor(db, r, s);
  return { to: `${r.recipientName} <${r.recipientEmail}>`, from, replyTo: s.academyEmail || null, subject: e.subject, text: redactSecrets(e.text, r.actionUrl) };
}

export async function createCustomNotification(input: { instructorId: string; lessonId: string | null; scheduledFor: string; subject: string; message: string }, actorId: string) {
  const s = await getSettings();
  const at = zonedLocalToUtc(input.scheduledFor, s.timeZone);
  if (at.getTime() < Date.now() - 60_000) throw validationFailed({ scheduledFor: "Choose a time in the future (or now)" });
  const inst = await db.query.instructors.findFirst({ where: eq(instructors.id, input.instructorId) });
  if (!inst) throw validationFailed({ instructorId: "This instructor no longer exists" });
  if (inst.status !== "ACTIVE") throw validationFailed({ instructorId: "This instructor is inactive" });
  if (input.lessonId && !(await db.query.lessons.findFirst({ where: eq(lessons.id, input.lessonId) }))) throw validationFailed({ lessonId: "This lesson no longer exists" });
  return db.transaction(async (tx) => {
    const row = await insertNotification(tx, {
      type: "CUSTOM", instructorId: inst.id, lessonId: input.lessonId, recipientName: inst.fullName, recipientEmail: inst.email,
      subject: input.subject, customMessage: input.message, scheduledFor: at < new Date() ? new Date() : at, createdByUserId: actorId, pinned: true,
    });
    await logActivity(tx, { actorUserId: actorId, entityType: "notification", entityId: row!.id, action: "created", summary: `Scheduled a message to ${inst.fullName}: “${input.subject}”` });
    return row!;
  });
}

export async function updateNotification(id: string, input: { scheduledFor?: string; subject?: string; message?: string }, actorId: string) {
  const r = await getRow(id);
  if (r.status !== "SCHEDULED") throw conflict("Only scheduled notifications can be changed.");
  const patch: Partial<typeof notifications.$inferInsert> = {};
  if (input.scheduledFor) {
    const s = await getSettings();
    const at = zonedLocalToUtc(input.scheduledFor, s.timeZone);
    if (at.getTime() < Date.now() - 60_000) throw validationFailed({ scheduledFor: "Choose a time in the future" });
    if (r.lessonId && REMINDER_TYPES.includes(r.type as (typeof REMINDER_TYPES)[number])) {
      const lesson = await db.query.lessons.findFirst({ where: eq(lessons.id, r.lessonId) });
      if (lesson?.startsAt && at >= lesson.startsAt) throw validationFailed({ scheduledFor: "Choose a time before the lesson starts" });
    }
    patch.scheduledFor = at;
    patch.pinned = true;
  }
  if (input.subject !== undefined || input.message !== undefined) {
    if (r.type !== "CUSTOM") throw validationFailed({ subject: "Only custom messages can be edited. Other emails use the standard templates." });
    if (input.subject !== undefined) patch.subject = input.subject;
    if (input.message !== undefined) patch.customMessage = input.message;
  }
  await db.update(notifications).set(patch).where(eq(notifications.id, id));
  await logActivity(db, { actorUserId: actorId, entityType: "notification", entityId: id, action: "updated", summary: `${input.scheduledFor ? "Rescheduled" : "Edited"} ${r.type === "CUSTOM" ? "a custom message" : "a notification"} to ${r.recipientName}` });
  kickScheduler();
}

export async function cancelNotification(id: string, actorId: string) {
  const r = await getRow(id);
  if (r.status !== "SCHEDULED") throw conflict("Only scheduled notifications can be cancelled.");
  await db.update(notifications).set({ status: "CANCELLED", cancelReason: "Cancelled by admin", actionUrl: null }).where(and(eq(notifications.id, id), eq(notifications.status, "SCHEDULED")));
  await logActivity(db, { actorUserId: actorId, entityType: "notification", entityId: id, action: "cancelled", summary: `Cancelled a notification to ${r.recipientName}` });
}

export async function retryNotification(id: string, actorId: string) {
  const r = await getRow(id);
  if (r.status !== "FAILED") throw conflict("Only failed notifications can be retried.");
  if (r.type === "ACCOUNT_INVITE" || r.type === "PASSWORD_RESET") throw conflict("Account links can’t be resent from here. Use “Resend invitation” on the instructor’s page.");
  await db.update(notifications).set({ status: "SCHEDULED", scheduledFor: new Date(), attempts: 0, lastError: null }).where(eq(notifications.id, id));
  await logActivity(db, { actorUserId: actorId, entityType: "notification", entityId: id, action: "retried", summary: `Retrying a notification to ${r.recipientName}` });
  kickScheduler();
}

export async function deleteNotification(id: string, actorId: string) {
  const r = await getRow(id);
  if (r.status === "SCHEDULED" || r.status === "SENDING") throw conflict("Cancel this notification before deleting it.");
  await db.delete(notifications).where(eq(notifications.id, id));
  await logActivity(db, { actorUserId: actorId, entityType: "notification", entityId: null, action: "deleted", summary: `Deleted a ${r.status.toLowerCase()} notification to ${r.recipientName} from history` });
}

// ---------- delivery ----------

/** Re-checks that a reminder still makes sense right before sending it. */
async function stillRelevant(r: Row): Promise<string | null> {
  if (r.instructorId) {
    const inst = await db.query.instructors.findFirst({ where: eq(instructors.id, r.instructorId) });
    if (!inst) return "Instructor was deleted";
    if (inst.status !== "ACTIVE") return "Instructor is inactive";
  }
  if (r.type === "LESSON_ASSIGNED" || REMINDER_TYPES.includes(r.type as (typeof REMINDER_TYPES)[number])) {
    const lesson = r.lessonId ? await db.query.lessons.findFirst({ where: eq(lessons.id, r.lessonId), with: { submission: true } }) : null;
    if (!lesson) return "Lesson was deleted";
    if (lesson.status !== "SCHEDULED") return `Lesson is ${lesson.status.toLowerCase()}`;
    if (lesson.instructorId !== r.instructorId) return "Lesson was reassigned";
    if (r.type !== "LESSON_ASSIGNED") {
      const sub = lesson.submission;
      if (!sub || !["PENDING", "REVISION_REQUESTED", "OVERDUE"].includes(sub.status)) return "Topic was submitted";
      if (!lesson.startsAt) return "Lesson has no date";
      if (lesson.startsAt <= new Date()) return "Lesson has already started";
      if (!lesson.topicDeadline || !r.dedupeKey?.includes(`:${lesson.topicDeadline.getTime()}:`)) return "Deadline changed";
    }
  }
  if (r.type === "ACCOUNT_INVITE" && r.userId) {
    const u = await db.query.users.findFirst({ where: eq(users.id, r.userId) });
    if (!u) return "Account was deleted";
    if (u.passwordHash) return "Account is already active";
  }
  return null;
}

export async function deliver(r: Row) {
  const reason = await stillRelevant(r);
  if (reason) {
    await db.update(notifications).set({ status: "CANCELLED", cancelReason: AUTO + reason, actionUrl: null }).where(eq(notifications.id, r.id));
    return "CANCELLED" as const;
  }
  const s = await getSettings();
  const email = await contextFor(db, r, s);
  const historyText = redactSecrets(email.text, r.actionUrl);
  try {
    const out = await sendEmail({ to: { name: r.recipientName, email: r.recipientEmail }, replyTo: s.academyEmail || null, subject: email.subject, text: email.text, html: email.html });
    await db
      .update(notifications)
      .set({ status: out.mode === "smtp" ? "SENT" : "LOGGED", sentAt: new Date(), providerMessageId: out.mode === "smtp" ? out.messageId : null, subject: email.subject, bodyText: historyText, lastError: null, actionUrl: null })
      .where(eq(notifications.id, r.id));
    return out.mode === "smtp" ? ("SENT" as const) : ("LOGGED" as const);
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    const final = r.attempts >= MAX_ATTEMPTS;
    await db
      .update(notifications)
      .set(final ? { status: "FAILED", lastError: msg, subject: email.subject, bodyText: historyText, actionUrl: null } : { status: "SCHEDULED", lastError: msg, scheduledFor: new Date(Date.now() + RETRY_DELAYS_MIN[Math.min(r.attempts - 1, RETRY_DELAYS_MIN.length - 1)] * 60_000) })
      .where(eq(notifications.id, r.id));
    return final ? ("FAILED" as const) : ("RETRY" as const);
  }
}

/** Claims due notifications atomically (safe with several app instances). */
export async function claimDue(limit = 20): Promise<Row[]> {
  const res = await db.execute<Record<string, unknown>>(sql`
    update notifications set status = 'SENDING', attempts = attempts + 1, last_attempt_at = now(), updated_at = now()
    where id in (
      select id from notifications where status = 'SCHEDULED' and scheduled_for <= now()
      order by scheduled_for limit ${limit} for update skip locked
    ) returning id`);
  const ids = res.rows.map((r) => r.id as string);
  if (!ids.length) return [];
  return db.select().from(notifications).where(inArray(notifications.id, ids)).orderBy(asc(notifications.scheduledFor));
}

/** Rows stuck in SENDING (e.g. the server restarted mid-send) go back to the queue. */
export async function recoverStuck() {
  await db.update(notifications).set({ status: "SCHEDULED" }).where(and(eq(notifications.status, "SENDING"), lte(notifications.lastAttemptAt, new Date(Date.now() - 10 * 60_000))));
}

/** Sends one notification now (used by "Send test email"). */
export async function createTestEmail(to: string, actorId: string) {
  const [u] = await db.select().from(users).where(eq(users.id, actorId));
  // Inserted directly as SENDING so the background scheduler can never claim it first.
  const [row] = await db.insert(notifications).values({ type: "TEST", status: "SENDING", attempts: 1, lastAttemptAt: new Date(), recipientName: u?.name ?? to, recipientEmail: to, scheduledFor: new Date(), createdByUserId: actorId, userId: actorId }).returning();
  await deliver({ ...row, attempts: MAX_ATTEMPTS }); // a test email is not retried
  return getNotification(row.id);
}

// ---------- scheduler hook ----------
let kick: (() => void) | null = null;
export function setSchedulerKick(fn: (() => void) | null) {
  kick = fn;
}
function kickScheduler() {
  kick?.();
}

