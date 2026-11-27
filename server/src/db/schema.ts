// Academy Lesson Assistant — PostgreSQL schema (Drizzle ORM).
import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  DATE_FORMATS, INSTRUCTOR_STATUSES, LESSON_STATUSES, NOTIFICATION_STATUSES, NOTIFICATION_TYPES, ROLES,
  SUBMISSION_EVENT_TYPES, SUBMISSION_STATUSES, TIME_FORMATS,
} from "@shared/enums";
import type { SubmissionContentView } from "@shared/types";

export const roleEnum = pgEnum("role", ROLES);
export const lessonStatusEnum = pgEnum("lesson_status", LESSON_STATUSES);
export const instructorStatusEnum = pgEnum("instructor_status", INSTRUCTOR_STATUSES);
export const submissionStatusEnum = pgEnum("submission_status", SUBMISSION_STATUSES);
export const submissionEventEnum = pgEnum("submission_event_type", SUBMISSION_EVENT_TYPES);
export const notificationTypeEnum = pgEnum("notification_type", NOTIFICATION_TYPES);
export const notificationStatusEnum = pgEnum("notification_status", NOTIFICATION_STATUSES);
export const tokenPurposeEnum = pgEnum("token_purpose", ["INVITE", "RESET"]);
export const dateFormatEnum = pgEnum("date_format", DATE_FORMATS);
export const timeFormatEnum = pgEnum("time_format", TIME_FORMATS);

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (n: string) => timestamp(n, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => sql`now()`);

// ---------- people ----------

export const instructors = pgTable(
  "instructors",
  {
    id: id(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    specialization: text("specialization"), // optional
    bio: text("bio"),
    status: instructorStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("instructors_email_unique").on(sql`lower(${t.email})`), index("instructors_name_idx").on(t.fullName)],
);

/** Login accounts. Admins have a name; instructor accounts are linked 1:1 to an instructor. */
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name"),
    passwordHash: text("password_hash"), // null until an invited instructor sets a password
    role: roleEnum("role").notNull(),
    instructorId: uuid("instructor_id").references(() => instructors.id, { onDelete: "cascade" }),
    lastLoginAt: ts("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`), uniqueIndex("users_instructor_unique").on(t.instructorId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // SHA-256 of the random cookie token
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: text("id").primaryKey(), // SHA-256 of the token in the emailed link
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    purpose: tokenPurposeEnum("purpose").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId)],
);

// ---------- groups ----------

/** A cohort of lessons, e.g. "Academy 2.4". */
export const groups = pgTable(
  "groups",
  {
    id: id(),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("groups_name_unique").on(sql`lower(${t.name})`)],
);

// ---------- lessons & submissions ----------

export const lessons = pgTable(
  "lessons",
  {
    id: id(),
    title: text("title").notNull(),
    courseName: text("course_name"),
    studentGroup: text("student_group"),
    description: text("description"),
    groupId: uuid("group_id").references(() => groups.id, { onDelete: "set null" }),
    instructorId: uuid("instructor_id").references(() => instructors.id, { onDelete: "set null" }),
    startsAt: ts("starts_at"), // optional until the lesson is scheduled
    topicDeadline: ts("topic_deadline"),
    status: lessonStatusEnum("status").notNull().default("DRAFT"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("lessons_starts_at_idx").on(t.startsAt),
    index("lessons_status_idx").on(t.status),
    index("lessons_instructor_idx").on(t.instructorId),
    index("lessons_group_idx").on(t.groupId),
    // A lesson name is unique within its group (keeps seeding idempotent).
    uniqueIndex("lessons_group_title_unique").on(t.groupId, sql`lower(${t.title})`).where(sql`${t.groupId} is not null`),
  ],
);

/** One topic submission per lesson; it follows the lesson's assigned instructor. */
export const topicSubmissions = pgTable(
  "topic_submissions",
  {
    id: id(),
    lessonId: uuid("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
    instructorId: uuid("instructor_id").references(() => instructors.id, { onDelete: "set null" }),
    status: submissionStatusEnum("status").notNull().default("PENDING"),
    title: text("title"),
    description: text("description"),
    notes: text("notes"),
    version: integer("version").notNull().default(0),
    submittedAt: ts("submitted_at"),
    reviewedAt: ts("reviewed_at"),
    reviewComment: text("review_comment"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("topic_submissions_lesson_unique").on(t.lessonId), index("topic_submissions_status_idx").on(t.status), index("topic_submissions_instructor_idx").on(t.instructorId)],
);

export const submissionTopics = pgTable(
  "submission_topics",
  {
    id: id(),
    submissionId: uuid("submission_id").notNull().references(() => topicSubmissions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
  },
  (t) => [index("submission_topics_submission_idx").on(t.submissionId, t.position)],
);

export const submissionSubtopics = pgTable(
  "submission_subtopics",
  {
    id: id(),
    topicId: uuid("topic_id").notNull().references(() => submissionTopics.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    details: text("details"),
  },
  (t) => [index("submission_subtopics_topic_idx").on(t.topicId, t.position)],
);

export const submissionLinks = pgTable(
  "submission_links",
  {
    id: id(),
    submissionId: uuid("submission_id").notNull().references(() => topicSubmissions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    label: text("label"),
    url: text("url").notNull(),
  },
  (t) => [index("submission_links_submission_idx").on(t.submissionId, t.position)],
);

/** Review history. `snapshot` keeps exactly what was submitted at that version. */
export const submissionEvents = pgTable(
  "submission_events",
  {
    id: id(),
    submissionId: uuid("submission_id").notNull().references(() => topicSubmissions.id, { onDelete: "cascade" }),
    type: submissionEventEnum("type").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    comment: text("comment"),
    version: integer("version").notNull().default(0),
    snapshot: jsonb("snapshot").$type<SubmissionContentView & { submittedAt?: string }>(),
    createdAt: createdAt(),
  },
  (t) => [index("submission_events_submission_idx").on(t.submissionId, t.createdAt)],
);

// ---------- notifications ----------

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    type: notificationTypeEnum("type").notNull(),
    status: notificationStatusEnum("status").notNull().default("SCHEDULED"),
    instructorId: uuid("instructor_id").references(() => instructors.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    lessonId: uuid("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    submissionId: uuid("submission_id").references(() => topicSubmissions.id, { onDelete: "set null" }),
    // Recipient snapshot keeps history readable after a person or lesson is deleted.
    recipientName: text("recipient_name").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    // Subject/body are rendered when the message is sent (custom messages store theirs up front).
    subject: text("subject"),
    bodyText: text("body_text"),
    customMessage: text("custom_message"),
    // Secret link for invite/reset emails; cleared after sending.
    actionUrl: text("action_url"),
    scheduledFor: ts("scheduled_for").notNull(),
    // True once an admin reschedules it, so automatic re-syncs never move it back.
    pinned: boolean("pinned").notNull().default(false),
    attempts: integer("attempts").notNull().default(0),
    lastAttemptAt: ts("last_attempt_at"),
    lastError: text("last_error"),
    sentAt: ts("sent_at"),
    providerMessageId: text("provider_message_id"),
    cancelReason: text("cancel_reason"),
    // Prevents duplicate reminders: one row per (kind, submission, deadline) etc.
    dedupeKey: text("dedupe_key"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("notifications_dedupe_unique").on(t.dedupeKey),
    index("notifications_due_idx").on(t.status, t.scheduledFor),
    index("notifications_lesson_idx").on(t.lessonId),
    index("notifications_instructor_idx").on(t.instructorId),
  ],
);

// ---------- settings & activity ----------

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  academyName: text("academy_name").notNull().default("Academy"),
  academyEmail: text("academy_email").notNull().default(""),
  academyWebsite: text("academy_website").notNull().default(""),
  timeZone: text("time_zone").notNull().default("Asia/Yerevan"),
  dateFormat: dateFormatEnum("date_format").notNull().default("DMY"),
  timeFormat: timeFormatEnum("time_format").notNull().default("24h"),
  defaultDeadlineDays: integer("default_deadline_days").notNull().default(3),
  firstReminderDays: integer("first_reminder_days").notNull().default(3),
  deadlineReminderHours: integer("deadline_reminder_hours").notNull().default(24),
  sendOverdueNotice: boolean("send_overdue_notice").notNull().default(true),
  notifyOnAssignment: boolean("notify_on_assignment").notNull().default(true),
  notifyOnReview: boolean("notify_on_review").notNull().default(true),
  updatedAt: updatedAt(),
});

export const activityLog = pgTable(
  "activity_log",
  {
    id: id(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    action: text("action").notNull(),
    summary: text("summary").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("activity_log_created_idx").on(t.createdAt)],
);

// ---------- relations ----------
export const instructorsRelations = relations(instructors, ({ many, one }) => ({ lessons: many(lessons), submissions: many(topicSubmissions), user: one(users, { fields: [instructors.id], references: [users.instructorId] }) }));
export const usersRelations = relations(users, ({ one }) => ({ instructor: one(instructors, { fields: [users.instructorId], references: [instructors.id] }) }));
export const lessonsRelations = relations(lessons, ({ one }) => ({
  group: one(groups, { fields: [lessons.groupId], references: [groups.id] }),
  instructor: one(instructors, { fields: [lessons.instructorId], references: [instructors.id] }),
  submission: one(topicSubmissions, { fields: [lessons.id], references: [topicSubmissions.lessonId] }),
}));
export const topicSubmissionsRelations = relations(topicSubmissions, ({ one, many }) => ({
  lesson: one(lessons, { fields: [topicSubmissions.lessonId], references: [lessons.id] }),
  instructor: one(instructors, { fields: [topicSubmissions.instructorId], references: [instructors.id] }),
  topics: many(submissionTopics),
  links: many(submissionLinks),
  events: many(submissionEvents),
}));
export const submissionTopicsRelations = relations(submissionTopics, ({ one, many }) => ({
  submission: one(topicSubmissions, { fields: [submissionTopics.submissionId], references: [topicSubmissions.id] }),
  subtopics: many(submissionSubtopics),
}));
export const submissionSubtopicsRelations = relations(submissionSubtopics, ({ one }) => ({ topic: one(submissionTopics, { fields: [submissionSubtopics.topicId], references: [submissionTopics.id] }) }));
export const submissionLinksRelations = relations(submissionLinks, ({ one }) => ({ submission: one(topicSubmissions, { fields: [submissionLinks.submissionId], references: [topicSubmissions.id] }) }));
export const submissionEventsRelations = relations(submissionEvents, ({ one }) => ({
  submission: one(topicSubmissions, { fields: [submissionEvents.submissionId], references: [topicSubmissions.id] }),
  actor: one(users, { fields: [submissionEvents.actorUserId], references: [users.id] }),
}));
export const notificationsRelations = relations(notifications, ({ one }) => ({
  lesson: one(lessons, { fields: [notifications.lessonId], references: [lessons.id] }),
  instructor: one(instructors, { fields: [notifications.instructorId], references: [instructors.id] }),
}));

export const groupsRelations = relations(groups, ({ many }) => ({ lessons: many(lessons) }));

/** Small key/value store for one-off bookkeeping, e.g. which data seeds have been applied. */
export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  createdAt: createdAt(),
});
