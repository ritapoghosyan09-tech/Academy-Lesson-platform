import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CalendarClock, CalendarDays, CalendarPlus, CheckCircle2, Inbox, MailWarning, UserPlus, Users } from "lucide-react";
import { SUBMISSION_STATUSES, SUBMISSION_STATUS_LABELS } from "@shared/enums";
import type { LessonSummary } from "@shared/types";
import { useDashboard } from "@/api/hooks";
import { useAuth } from "@/lib/auth";
import { relative, useFormat } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card, LessonBadge, PageHeader, StatCard, SUBMISSION_TONE, SWATCH, SubmissionBadge } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage } from "@/components/ui/feedback";

const viewAll = (to: string, label: string) => <Link to={to} className="link inline-flex items-center gap-1 text-[13px] hover:no-underline">{label} <ArrowRight className="size-3.5" /></Link>;

export function DashboardPage() {
  const { user } = useAuth();
  const q = useDashboard();
  const fmt = useFormat();
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const t = d.totals;
  const statusTotal = Object.values(d.submissionStatus).reduce((a, b) => a + b, 0);
  // Upcoming lessons whose topic still needs someone's action.
  const attention = d.upcomingLessons.filter((l): l is LessonSummary & { submission: NonNullable<LessonSummary["submission"]> } => Boolean(l.submission && ["OVERDUE", "SUBMITTED", "REVISION_REQUESTED", "PENDING"].includes(l.submission.status)));
  const order = { OVERDUE: 0, SUBMITTED: 1, REVISION_REQUESTED: 2, PENDING: 3, APPROVED: 4 } as const;
  attention.sort((a, b) => order[a.submission.status] - order[b.submission.status]);

  return (
    <>
      <PageHeader eyebrow={fmt.today()} title={`Welcome back, ${user?.name.split(" ")[0] ?? ""}`} description="Lessons, instructor topics and reminders at a glance."
        actions={<><ButtonLink to="/instructors/new" icon={<UserPlus />} className="hidden sm:inline-flex">Add instructor</ButtonLink><ButtonLink to="/lessons/new" variant="primary" icon={<CalendarPlus />}>Create lesson</ButtonLink></>} />

      {!d.email.configured && (
        <div className="mb-5"><Notice tone="warn" icon={<MailWarning />}><b className="font-semibold">Email is in development mode.</b> Notifications are logged on the server, not delivered. <Link to="/settings?tab=email" className="font-medium underline underline-offset-2">Email settings</Link></Notice></div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard to="/lessons?when=all" icon={<CalendarDays />} label="Total lessons" value={t.lessons} accent="slate" />
        <StatCard to="/lessons" icon={<CalendarClock />} label="Upcoming" value={t.upcoming} note="scheduled lessons" accent="blue" />
        <StatCard to="/instructors" icon={<Users />} label="Instructors" value={t.instructors} accent="violet" />
        <StatCard to="/submissions?status=SUBMITTED" icon={<CheckCircle2 />} label="Topics received" value={t.topicsReceived} accent="green" />
        <StatCard to="/submissions?status=PENDING" icon={<Inbox />} label="Pending" value={t.pending} note="awaiting topics" accent="amber" />
        <StatCard to="/submissions?status=OVERDUE" icon={<AlertTriangle />} label="Overdue" value={t.overdue} note={t.overdue ? "past the deadline" : "all on time"} accent={t.overdue ? "red" : "slate"} emphasis={t.overdue > 0} />
      </div>

      {t.lessons === 0 ? (
        <div className="card">
          <EmptyState icon={<CalendarPlus />} title="Set up your first lesson" action={<div className="flex flex-wrap justify-center gap-2"><ButtonLink to="/instructors/new">Add an instructor</ButtonLink><ButtonLink to="/lessons/new" variant="primary">Create lesson</ButtonLink></div>}>
            Add instructors, then schedule lessons with a topic deadline. Instructors are emailed and submit their topics in the instructor portal.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
          <Card className="lg:col-span-2" title="Submission overview" description={`${statusTotal} topic submission${statusTotal === 1 ? "" : "s"} across all lessons`} action={viewAll("/submissions", "View all")}>
            {statusTotal === 0 ? <p className="text-sm text-fg-muted">No submissions yet. They’re created when a lesson is scheduled with an instructor.</p> : (
              <>
                <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={SUBMISSION_STATUSES.map((s) => `${SUBMISSION_STATUS_LABELS[s]} ${d.submissionStatus[s]}`).join(", ")}>
                  {SUBMISSION_STATUSES.filter((s) => d.submissionStatus[s] > 0).map((s) => <div key={s} className={SWATCH[SUBMISSION_TONE[s]]} style={{ width: `${(d.submissionStatus[s] / statusTotal) * 100}%` }} />)}
                </div>
                <ul className="mt-4 grid gap-x-6 sm:grid-cols-2">
                  {SUBMISSION_STATUSES.map((s) => (
                    <li key={s}>
                      <Link to={`/submissions?status=${s}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-hover">
                        <span className={`size-2.5 rounded-[3px] ${SWATCH[SUBMISSION_TONE[s]]}`} />
                        <span className="flex-1 text-fg-muted">{SUBMISSION_STATUS_LABELS[s]}</span>
                        <span className="font-semibold text-fg tabular-nums">{d.submissionStatus[s]}</span>
                        <span className="w-10 text-right text-[12px] text-fg-muted tabular-nums">{Math.round((d.submissionStatus[s] / statusTotal) * 100)}%</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card title="Needs attention" padded={false} description="Upcoming lessons waiting on a topic or a review">
            {attention.length === 0 ? <div className="flex items-center gap-2 px-5 py-6 text-sm text-fg-muted"><CheckCircle2 className="size-4 text-emerald-600" /> Nothing waiting right now.</div> : (
              <ul className="divide-y divide-line">
                {attention.slice(0, 5).map((l) => (
                  <li key={l.id}>
                    <Link to={l.submission.status === "SUBMITTED" ? `/submissions/${l.submission.id}` : `/lessons/${l.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-hover">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{l.title}</p>
                        <p className={`truncate text-[12.5px] ${l.submission.status === "OVERDUE" ? "text-red-600" : "text-fg-muted"}`}>
                          {l.submission.status === "SUBMITTED" ? `Ready for review · ${l.instructor?.fullName ?? ""}` : `Topic due ${relative(l.topicDeadline)}`}
                        </p>
                      </div>
                      <SubmissionBadge s={l.submission.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="lg:col-span-2" title="Upcoming lessons" padded={false} action={viewAll("/lessons", "All lessons")}>
            {d.upcomingLessons.length === 0 ? <p className="px-5 py-6 text-sm text-fg-muted">No scheduled lessons coming up.</p> : (
              <ul className="divide-y divide-line">
                {d.upcomingLessons.map((l) => (
                  <li key={l.id}>
                    <Link to={`/lessons/${l.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-hover">
                      <div className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-line bg-surface py-1 leading-none shadow-xs">
                        <span className="text-[10.5px] font-semibold text-red-500 uppercase">{fmt.month(l.startsAt)}</span>
                        <span className="mt-0.5 text-[17px] font-semibold text-fg tabular-nums">{fmt.day(l.startsAt)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{l.title}</p>
                        <p className="truncate text-[12.5px] text-fg-muted">{fmt.weekday(l.startsAt)} {fmt.time(l.startsAt)} · {l.instructor?.fullName ?? "No instructor"}{l.courseName ? ` · ${l.courseName}` : ""}</p>
                      </div>
                      {l.submission ? <SubmissionBadge s={l.submission.status} className="hidden shrink-0 sm:inline-flex" /> : <LessonBadge s={l.status} className="hidden sm:inline-flex" />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="min-w-0 space-y-5">
            <Card title="Quick actions">
              <div className="grid gap-2">
                <ButtonLink to="/lessons/new" icon={<CalendarPlus />} className="justify-start">Create lesson</ButtonLink>
                <ButtonLink to="/submissions?status=SUBMITTED" icon={<CheckCircle2 />} className="justify-start">Review submitted topics</ButtonLink>
                <ButtonLink to="/instructors/new" icon={<UserPlus />} className="justify-start">Add instructor</ButtonLink>
              </div>
              <p className="mt-3 text-[12.5px] text-fg-muted">{d.scheduledNotifications} email{d.scheduledNotifications === 1 ? "" : "s"} scheduled · <Link to="/notifications" className="link">Notifications</Link></p>
            </Card>
            <Card title="Recent activity">
              {d.activity.length === 0 ? <p className="text-sm text-fg-muted">No activity yet.</p> : (
                <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[3px] before:w-px before:bg-line">
                  {d.activity.map((a) => (
                    <li key={a.id} className="relative flex gap-3">
                      <span className="mt-1.5 size-[7px] shrink-0 rounded-full bg-gray-300 ring-[3px] ring-surface" />
                      <div className="min-w-0">
                        <p className="text-[13px] leading-snug text-fg">{a.summary}</p>
                        <p className="mt-0.5 text-[12px] text-fg-muted">{relative(a.createdAt)}{a.actorName ? ` · ${a.actorName}` : " · System"}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
