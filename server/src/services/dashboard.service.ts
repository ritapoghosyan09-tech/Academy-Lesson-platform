import { count, eq, gte, and, sql } from "drizzle-orm";
import type { DashboardData } from "@shared/types";
import { db } from "../db/client";
import { instructors, lessons, notifications } from "../db/schema";
import { recentActivity } from "./activity.service";
import { emailStatus } from "./email/mailer";
import { upcomingLessons } from "./lessons.service";
import { statusCounts } from "./submissions.service";

export async function dashboard(): Promise<DashboardData> {
  const [[l], [up], [inst], status, upcoming, activity, [sched]] = await Promise.all([
    db.select({ n: count() }).from(lessons),
    db.select({ n: count() }).from(lessons).where(and(eq(lessons.status, "SCHEDULED"), gte(lessons.startsAt, new Date()))),
    db.select({ n: count() }).from(instructors),
    statusCounts(),
    upcomingLessons(8),
    recentActivity(10),
    db.select({ n: count() }).from(notifications).where(sql`${notifications.status} in ('SCHEDULED','SENDING')`),
  ]);
  return {
    totals: {
      lessons: l.n,
      upcoming: up.n,
      instructors: inst.n,
      topicsReceived: status.SUBMITTED + status.APPROVED + status.REVISION_REQUESTED,
      pending: status.PENDING + status.REVISION_REQUESTED,
      overdue: status.OVERDUE,
    },
    submissionStatus: status,
    upcomingLessons: upcoming,
    activity,
    email: emailStatus(),
    scheduledNotifications: sched.n,
  };
}
