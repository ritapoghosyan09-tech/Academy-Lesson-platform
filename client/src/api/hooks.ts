// React Query hooks for every API resource.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DashboardData, EmailStatus, GroupDetail, GroupSummary, InstructorDetail, InstructorSummary, LessonDetail, LessonSummary, NotificationItem, NotificationPreview,
  Paginated, PortalLesson, PortalLessonDetail, Settings, SubmissionDetail, SubmissionSummary,
} from "@shared/types";
import type { NotificationStatus, SubmissionStatus } from "@shared/enums";
import { api } from "./client";

type Q = Record<string, string | number | undefined>;

export const keys = {
  dashboard: ["dashboard"] as const,
  lessons: (q?: Q) => ["lessons", q ?? {}] as const,
  lesson: (id: string) => ["lesson", id] as const,
  instructors: (q?: Q) => ["instructors", q ?? {}] as const,
  instructor: (id: string) => ["instructor", id] as const,
  submissions: (q?: Q) => ["submissions", q ?? {}] as const,
  submission: (id: string) => ["submission", id] as const,
  notifications: (q?: Q) => ["notifications", q ?? {}] as const,
  settings: ["settings"] as const,
};

// After any write, refresh everything derived from it (cheap for an internal tool).
export function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
}

export const useDashboard = () => useQuery({ queryKey: keys.dashboard, queryFn: () => api<DashboardData>("/dashboard") });

export const useLessons = (q: Q) => useQuery({ queryKey: keys.lessons(q), queryFn: () => api<Paginated<LessonSummary>>("/lessons", { query: q }), placeholderData: keepPreviousData });
export const useLesson = (id: string) => useQuery({ queryKey: keys.lesson(id), queryFn: () => api<LessonDetail>(`/lessons/${id}`) });
export const useLessonOptions = () => useQuery({ queryKey: ["lessonOptions"], queryFn: () => api<{ id: string; title: string; startsAt: string | null; status: string }[]>("/lessons/options") });

export const useInstructors = (q: Q) => useQuery({ queryKey: keys.instructors(q), queryFn: () => api<Paginated<InstructorSummary>>("/instructors", { query: q }), placeholderData: keepPreviousData });
export const useInstructor = (id: string) => useQuery({ queryKey: keys.instructor(id), queryFn: () => api<InstructorDetail>(`/instructors/${id}`) });
export const useInstructorOptions = () => useQuery({ queryKey: ["instructorOptions"], queryFn: () => api<{ id: string; fullName: string; email: string; status: string; specialization: string | null }[]>("/instructors/options") });

export const useSubmissions = (q: Q) => useQuery({ queryKey: keys.submissions(q), queryFn: () => api<Paginated<SubmissionSummary>>("/submissions", { query: q }), placeholderData: keepPreviousData });
export const useSubmissionCounts = () => useQuery({ queryKey: ["submissionCounts"], queryFn: () => api<Record<SubmissionStatus, number>>("/submissions/counts") });
export const useSubmission = (id: string) => useQuery({ queryKey: keys.submission(id), queryFn: () => api<SubmissionDetail>(`/submissions/${id}`) });

export const useNotifications = (q: Q) =>
  useQuery({ queryKey: keys.notifications(q), queryFn: () => api<Paginated<NotificationItem> & { counts: Record<NotificationStatus, number> }>("/notifications", { query: q }), placeholderData: keepPreviousData, refetchInterval: 30_000 });
export const useNotification = (id: string | null) => useQuery({ queryKey: ["notification", id], queryFn: () => api<NotificationItem & { preview: NotificationPreview }>(`/notifications/${id}`), enabled: Boolean(id) });

export const useGroups = () => useQuery({ queryKey: ["groups"], queryFn: () => api<GroupSummary[]>("/groups") });
export const useGroup = (id: string) => useQuery({ queryKey: ["group", id], queryFn: () => api<GroupDetail>(`/groups/${id}`), enabled: Boolean(id) });
export const useGroupOptions = () => useQuery({ queryKey: ["groupOptions"], queryFn: () => api<{ id: string; name: string }[]>("/groups/options") });

export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => api<Settings>("/settings") });
export const useEmailStatus = () => useQuery({ queryKey: ["emailStatus"], queryFn: () => api<EmailStatus>("/settings/email") });

export const usePortalLessons = () => useQuery({ queryKey: ["portalLessons"], queryFn: () => api<PortalLesson[]>("/portal/lessons") });
export const usePortalLesson = (id: string) => useQuery({ queryKey: ["portalLesson", id], queryFn: () => api<PortalLessonDetail>(`/portal/lessons/${id}`) });

/** Generic mutation with cache refresh. */
export function useApiMutation<TBody, TResult = unknown>(fn: (body: TBody) => Promise<TResult>) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidate() });
}
