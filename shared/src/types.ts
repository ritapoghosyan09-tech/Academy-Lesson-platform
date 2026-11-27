// Shapes returned by the API.
import type { DateFormat, InstructorStatus, LessonStatus, NotificationStatus, NotificationType, Role, SubmissionEventType, SubmissionStatus, TimeFormat } from "./enums";

export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number; pageCount: number }
export interface ApiErrorBody { error: { message: string; code: string; fields?: Record<string, string> } }

export interface AppConfig { academyName: string; timeZone: string; dateFormat: DateFormat; timeFormat: TimeFormat; defaultDeadlineDays: number }
export interface SessionUser { id: string; email: string; name: string; role: Role; instructorId: string | null }
export interface MeResponse { user: SessionUser; config: AppConfig }

export interface InstructorRef { id: string; fullName: string; email: string }
export interface LessonSummary {
  id: string; title: string; courseName: string | null; studentGroup: string | null; status: LessonStatus;
  startsAt: string | null; topicDeadline: string | null; updatedAt: string;
  group: { id: string; name: string } | null;
  instructor: InstructorRef | null;
  submission: { id: string; status: SubmissionStatus } | null;
}
export interface LessonDetail extends LessonSummary { description: string | null; createdAt: string }

export interface InstructorSummary {
  id: string; fullName: string; email: string; specialization: string | null; status: InstructorStatus; createdAt: string;
  account: "ACTIVE" | "INVITED" | "NONE"; upcomingLessons: number; pendingSubmissions: number;
}
export interface InstructorDetail extends InstructorSummary { bio: string | null; updatedAt: string; lessons: LessonSummary[]; submissions: SubmissionSummary[] }

export interface SubmissionTopic { title: string; details: string; subtopics: { title: string; details: string }[] }
export interface SubmissionSummary {
  id: string; status: SubmissionStatus; title: string | null; version: number; submittedAt: string | null; reviewedAt: string | null; updatedAt: string;
  lesson: { id: string; title: string; startsAt: string | null; topicDeadline: string | null; status: LessonStatus };
  instructor: InstructorRef | null;
}
export interface SubmissionEvent { id: string; type: SubmissionEventType; comment: string | null; version: number; actorName: string | null; createdAt: string; snapshot: (SubmissionContentView & { submittedAt?: string }) | null }
export interface SubmissionContentView { title: string; description: string; notes: string; topics: SubmissionTopic[]; links: { label: string; url: string }[] }
export interface SubmissionDetail extends SubmissionSummary {
  description: string | null; notes: string | null; reviewComment: string | null;
  topics: SubmissionTopic[]; links: { label: string; url: string }[]; events: SubmissionEvent[];
}

export interface NotificationItem {
  id: string; type: NotificationType; status: NotificationStatus; recipientName: string; recipientEmail: string;
  subject: string | null; scheduledFor: string; sentAt: string | null; attempts: number; lastError: string | null; cancelReason: string | null;
  createdAt: string; lesson: { id: string; title: string } | null; instructor: { id: string; fullName: string } | null; customMessage: string | null;
}
export interface NotificationPreview { to: string; from: string; replyTo: string | null; subject: string; text: string }

export interface Settings {
  academyName: string; academyEmail: string; academyWebsite: string; timeZone: string; dateFormat: DateFormat; timeFormat: TimeFormat;
  defaultDeadlineDays: number; firstReminderDays: number; deadlineReminderHours: number;
  sendOverdueNotice: boolean; notifyOnAssignment: boolean; notifyOnReview: boolean; updatedAt: string;
}
export interface EmailStatus { mode: "smtp" | "dev"; configured: boolean; host: string | null; port: number | null; from: string | null; secure: boolean; problem: string | null }

export interface ActivityItem { id: string; action: string; entityType: string; entityId: string | null; summary: string; actorName: string | null; createdAt: string }
export interface DashboardData {
  totals: { lessons: number; upcoming: number; instructors: number; topicsReceived: number; pending: number; overdue: number };
  submissionStatus: Record<SubmissionStatus, number>;
  upcomingLessons: LessonSummary[];
  activity: ActivityItem[];
  email: EmailStatus;
  scheduledNotifications: number;
}

export interface PortalLesson extends LessonSummary { description: string | null; submission: { id: string; status: SubmissionStatus } | null }
export interface PortalLessonDetail { lesson: LessonDetail; submission: SubmissionDetail | null; canEdit: boolean }

export interface GroupSummary { id: string; name: string; description: string | null; lessonCount: number; assignedCount: number; createdAt: string; updatedAt: string }
export interface GroupDetail extends GroupSummary { lessons: LessonSummary[] }
