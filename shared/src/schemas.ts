// Request validation shared by the frontend forms and the API.
import { z } from "zod";
import { DATE_FORMATS, INSTRUCTOR_STATUSES, LESSON_STATUSES, NOTIFICATION_STATUSES, NOTIFICATION_TYPES, SUBMISSION_STATUSES, TIME_FORMATS } from "./enums";
import { isValidTimeZone, LOCAL_DATETIME } from "./time";

const collapse = (v: string) => v.replace(/\s+/g, " ").trim();
const req = (label: string, max: number) =>
  z.string({ error: `${label} is required` }).transform(collapse).pipe(z.string().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`));
const opt = (label: string, max: number) =>
  z.string().max(max, `${label} must be ${max.toLocaleString("en")} characters or fewer`).transform((v) => v.trim()).optional().default("");

export const emailSchema = z
  .string({ error: "Email is required" })
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.string().min(1, "Email is required").max(254, "Email is too long").email("Enter a valid email address"));

const localDateTime = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .min(1, `${label} is required`)
    .regex(LOCAL_DATETIME, `Enter a valid ${label.toLowerCase()}`)
    .refine((v) => {
      const d = new Date(`${v}:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v.slice(0, 10));
    }, `Enter a valid ${label.toLowerCase()}`);

const uuidOrNull = z.union([z.uuid("Select a valid option"), z.literal(""), z.null()]).transform((v) => (v ? v : null));
export const password = z.string().min(10, "Use at least 10 characters").max(200, "Password is too long");

// ---------- lessons ----------
export const lessonInputSchema = z
  .object({
    title: req("Lesson title", 200),
    courseName: opt("Course", 120),
    studentGroup: opt("Student group", 120),
    description: opt("Description", 5000),
    groupId: uuidOrNull.default(null),
    instructorId: uuidOrNull.default(null),
    // Optional while a lesson is being planned; required to schedule or complete it.
    startsAt: z.union([localDateTime("Lesson date and time"), z.literal("")]).default(""),
    topicDeadline: z.union([localDateTime("Topic deadline"), z.literal("")]).default(""),
    status: z.enum(LESSON_STATUSES).default("DRAFT"),
  })
  .superRefine((v, ctx) => {
    if ((v.status === "SCHEDULED" || v.status === "COMPLETED") && !v.startsAt) ctx.addIssue({ code: "custom", path: ["startsAt"], message: `Set the lesson date and time to mark it ${v.status === "SCHEDULED" ? "scheduled" : "completed"}` });
    if (v.status === "SCHEDULED") {
      if (!v.instructorId) ctx.addIssue({ code: "custom", path: ["instructorId"], message: "Assign an instructor to schedule the lesson" });
      if (!v.topicDeadline) ctx.addIssue({ code: "custom", path: ["topicDeadline"], message: "Set a topic deadline to schedule the lesson" });
    }
    if (v.topicDeadline && v.startsAt && v.topicDeadline > v.startsAt) ctx.addIssue({ code: "custom", path: ["topicDeadline"], message: "The topic deadline must be before the lesson starts" });
  });
export type LessonInput = z.output<typeof lessonInputSchema>;
export type LessonFormValues = z.input<typeof lessonInputSchema>;

// ---------- instructors ----------
export const instructorInputSchema = z.object({
  fullName: req("Full name", 120),
  email: emailSchema,
  specialization: opt("Specialization", 120),
  bio: opt("Biography", 3000),
  status: z.enum(INSTRUCTOR_STATUSES).default("ACTIVE"),
  sendInvite: z.boolean().optional().default(true),
});
export type InstructorInput = z.output<typeof instructorInputSchema>;

export const assignInstructorSchema = z.object({ instructorId: uuidOrNull });

// ---------- groups ----------
export const groupInputSchema = z.object({
  name: req("Group name", 120),
  description: opt("Description", 2000),
});
export type GroupInput = z.output<typeof groupInputSchema>;

// ---------- topic submissions ----------
const linkUrl = z
  .string()
  .transform((v) => v.trim())
  .pipe(
    z.string().min(1, "URL is required").max(2000, "URL is too long").refine((v) => {
      try {
        const u = new URL(v);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    }, "Enter a full link starting with http:// or https://"),
  );

export const submissionContentSchema = z.object({
  title: req("Topic title", 200),
  description: z.string({ error: "Topic description is required" }).transform((v) => v.trim()).pipe(z.string().min(1, "Topic description is required").max(10000, "Description is too long")),
  notes: opt("Additional notes", 5000),
  topics: z
    .array(
      z.object({
        title: req("Topic title", 200),
        details: opt("Details", 5000),
        subtopics: z.array(z.object({ title: req("Subtopic title", 200), details: opt("Details", 3000) })).max(30, "At most 30 subtopics").default([]),
      }),
    )
    .max(50, "At most 50 topics")
    .default([]),
  links: z.array(z.object({ label: opt("Label", 200), url: linkUrl })).max(30, "At most 30 links").default([]),
});
export type SubmissionContent = z.output<typeof submissionContentSchema>;
export type SubmissionContentInput = z.input<typeof submissionContentSchema>;

export const adminSubmissionCreateSchema = submissionContentSchema.extend({ lessonId: z.uuid("Select a lesson") });
export const approveSchema = z.object({ comment: opt("Comment", 2000) });
export const revisionSchema = z.object({ comment: req("Revision comment", 2000) });

// ---------- notifications ----------
export const notificationCreateSchema = z.object({
  instructorId: z.uuid("Select an instructor"),
  lessonId: uuidOrNull.default(null),
  scheduledFor: localDateTime("Send time"),
  subject: req("Subject", 200),
  message: z.string().transform((v) => v.trim()).pipe(z.string().min(1, "Message is required").max(5000, "Message is too long")),
});
export const notificationUpdateSchema = z
  .object({ scheduledFor: localDateTime("Send time").optional(), subject: req("Subject", 200).optional(), message: z.string().trim().min(1, "Message is required").max(5000).optional() })
  .refine((v) => v.scheduledFor || v.subject || v.message, "Nothing to update");

// ---------- settings ----------
export const settingsInputSchema = z.object({
  academyName: req("Academy name", 80),
  academyEmail: z.union([z.literal(""), emailSchema]).default(""),
  academyWebsite: z.union([z.literal(""), linkUrl]).default(""),
  timeZone: z.string().refine(isValidTimeZone, "Unknown time zone"),
  dateFormat: z.enum(DATE_FORMATS),
  timeFormat: z.enum(TIME_FORMATS),
  defaultDeadlineDays: z.number().int().min(0, "0 or more").max(60, "At most 60"),
  firstReminderDays: z.number().int("Whole days only").min(1, "At least 1 day").max(30, "At most 30 days"),
  deadlineReminderHours: z.number().int("Whole hours only").min(1, "At least 1 hour").max(168, "At most 168 hours (7 days)"),
  sendOverdueNotice: z.boolean(),
  notifyOnAssignment: z.boolean(),
  notifyOnReview: z.boolean(),
});
export type SettingsInput = z.output<typeof settingsInputSchema>;

// ---------- auth ----------
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password").max(200) });
export const setPasswordSchema = z.object({ token: z.string().min(20).max(200), password }).extend({ confirmPassword: z.string() }).refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don’t match" });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: password, confirmPassword: z.string() })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don’t match" });
export const forgotPasswordSchema = z.object({ email: emailSchema });

// ---------- list queries ----------
const page = z.coerce.number().int().min(1).max(10000).optional().catch(undefined);
const pageSize = z.coerce.number().int().min(5).max(100).optional().catch(undefined);
const q = z.string().trim().max(200).optional().catch(undefined);
const optUuid = z.uuid().optional().catch(undefined);
const optDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined);

export const lessonListQuery = z.object({
  q, page, pageSize, instructorId: optUuid, groupId: optUuid, from: optDay, to: optDay,
  status: z.enum(LESSON_STATUSES).optional().catch(undefined),
  when: z.enum(["upcoming", "past", "all"]).optional().catch(undefined),
  sort: z.enum(["date_asc", "date_desc", "updated"]).optional().catch(undefined),
});
export const instructorListQuery = z.object({ q, page, pageSize, status: z.enum(INSTRUCTOR_STATUSES).optional().catch(undefined) });
export const submissionListQuery = z.object({ q, page, pageSize, lessonId: optUuid, instructorId: optUuid, status: z.enum(SUBMISSION_STATUSES).optional().catch(undefined) });
export const notificationListQuery = z.object({
  page, pageSize, instructorId: optUuid, lessonId: optUuid,
  status: z.enum(NOTIFICATION_STATUSES).optional().catch(undefined),
  type: z.enum(NOTIFICATION_TYPES).optional().catch(undefined),
  view: z.enum(["scheduled", "history", "all"]).optional().catch(undefined),
});

/** Flattens zod issues into { "topics.0.title": "message" }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
