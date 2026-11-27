// Statuses and types shared by the API and the frontend.

export const LESSON_STATUSES = ["DRAFT", "SCHEDULED", "COMPLETED", "CANCELLED"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];
export const LESSON_STATUS_LABELS: Record<LessonStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const INSTRUCTOR_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type InstructorStatus = (typeof INSTRUCTOR_STATUSES)[number];
export const INSTRUCTOR_STATUS_LABELS: Record<InstructorStatus, string> = { ACTIVE: "Active", INACTIVE: "Inactive" };

export const SUBMISSION_STATUSES = ["PENDING", "SUBMITTED", "APPROVED", "REVISION_REQUESTED", "OVERDUE"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  PENDING: "Pending",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  REVISION_REQUESTED: "Revision Requested",
  OVERDUE: "Overdue",
};

export const SUBMISSION_EVENT_TYPES = [
  "CREATED",
  "SUBMITTED",
  "RESUBMITTED",
  "APPROVED",
  "REVISION_REQUESTED",
  "MARKED_OVERDUE",
  "REASSIGNED",
  "EDITED_BY_ADMIN",
] as const;
export type SubmissionEventType = (typeof SUBMISSION_EVENT_TYPES)[number];

export const NOTIFICATION_TYPES = [
  "LESSON_ASSIGNED",
  "FIRST_REMINDER",
  "DEADLINE_REMINDER",
  "OVERDUE_NOTICE",
  "TOPIC_APPROVED",
  "REVISION_REQUESTED",
  "ACCOUNT_INVITE",
  "PASSWORD_RESET",
  "CUSTOM",
  "TEST",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  LESSON_ASSIGNED: "Lesson assigned",
  FIRST_REMINDER: "Submission reminder",
  DEADLINE_REMINDER: "Deadline reminder",
  OVERDUE_NOTICE: "Overdue notice",
  TOPIC_APPROVED: "Topic approved",
  REVISION_REQUESTED: "Revision requested",
  ACCOUNT_INVITE: "Account invitation",
  PASSWORD_RESET: "Password reset",
  CUSTOM: "Custom message",
  TEST: "Test email",
};

export const NOTIFICATION_STATUSES = ["SCHEDULED", "SENDING", "SENT", "LOGGED", "FAILED", "CANCELLED"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  SCHEDULED: "Scheduled",
  SENDING: "Sending",
  SENT: "Delivered",
  LOGGED: "Logged (dev mode)",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

export const ROLES = ["ADMIN", "INSTRUCTOR"] as const;
export type Role = (typeof ROLES)[number];

export const DATE_FORMATS = ["DMY", "MDY", "YMD"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export const TIME_FORMATS = ["24h", "12h"] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];
