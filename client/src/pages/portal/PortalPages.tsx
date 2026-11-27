import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, ChevronRight, Clock, CalendarClock, CheckCircle2, History, KeyRound, Pencil, RotateCcw, Send } from "lucide-react";
import { submissionContentSchema } from "@shared/schemas";
import type { PortalLesson, PortalLessonDetail } from "@shared/types";
import { api } from "@/api/client";
import { useInvalidate, usePortalLesson, usePortalLessons } from "@/api/hooks";
import { useAuth } from "@/lib/auth";
import { relative, useFormat } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, LessonBadge, PageHeader, SubmissionBadge } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage, SkeletonRows, useToast } from "@/components/ui/feedback";
import { FormError, StickyActions, useForm } from "@/components/ui/form";
import { fromDraft, toDraft, TopicContentView, TopicEditor } from "@/components/forms/TopicEditor";
import { ChangePasswordForm } from "@/components/forms/ChangePassword";
import { SubmissionHistory } from "@/pages/admin/SubmissionsPages";

const NEEDS_ACTION = new Set(["PENDING", "OVERDUE", "REVISION_REQUESTED"]);

export function PortalLessonsPage() {
  const { user } = useAuth();
  const q = usePortalLessons();
  const now = Date.now();
  const all = q.data ?? [];
  const todo = all.filter((l) => l.status === "SCHEDULED" && l.submission && NEEDS_ACTION.has(l.submission.status));
  const upcoming = all.filter((l) => !todo.includes(l) && (!l.startsAt || new Date(l.startsAt).getTime() >= now));
  const past = all.filter((l) => !todo.includes(l) && Boolean(l.startsAt) && new Date(l.startsAt!).getTime() < now);
  return (
    <>
      <PageHeader eyebrow={`Welcome, ${user?.name.split(" ")[0] ?? ""}`} title="My lessons" description="Submit the topic for each lesson before its deadline. You’ll get an email when it’s reviewed." />
      {q.isLoading ? <SkeletonRows rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !all.length ? (
        <div className="card"><EmptyState icon={<BookOpen className="size-5" />} title="No lessons yet">When the academy schedules a lesson for you, it appears here and you’ll get an email.</EmptyState></div>
      ) : (
        <div className="space-y-7">
          <div className="grid grid-cols-3 gap-2.5">
            {([["To submit", todo.length, todo.some((l) => l.submission?.status === "OVERDUE") ? "text-red-600" : "text-amber-700"], ["In review", all.filter((l) => l.submission?.status === "SUBMITTED").length, "text-brand-600"], ["Approved", all.filter((l) => l.submission?.status === "APPROVED").length, "text-emerald-700"]] as const).map(([label, n, cls]) => (
              <div key={label} className="card px-3.5 py-3"><p className="text-[12.5px] font-medium text-fg-muted">{label}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${n ? cls : "text-fg"}`}>{n}</p></div>
            ))}
          </div>
          {todo.length > 0 && <Section title="Needs your topic" items={todo} highlight />}
          {upcoming.length > 0 && <Section title="Upcoming" items={upcoming} />}
          {past.length > 0 && <Section title="Past" items={past} />}
        </div>
      )}
    </>
  );
}

function Section({ title, items, highlight }: { title: string; items: PortalLesson[]; highlight?: boolean }) {
  return (
    <section>
      <h2 className="section-title mb-2.5 flex items-center gap-2">{title} <span className="rounded-full bg-subtle px-1.5 py-px text-[11px] font-semibold tracking-normal text-fg-muted">{items.length}</span></h2>
      <div className="grid gap-2.5">{items.map((l) => <LessonCard key={l.id} l={l} highlight={highlight} />)}</div>
    </section>
  );
}

function DeadlinePill({ at, overdue }: { at: string; overdue: boolean }) {
  const soon = !overdue && new Date(at).getTime() - Date.now() < 2 * 86_400_000;
  const cls = overdue ? "bg-red-50 text-red-700 ring-red-200/70" : soon ? "bg-amber-50 text-amber-800 ring-amber-200/80" : "bg-gray-50 text-gray-700 ring-gray-200";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium whitespace-nowrap ring-1 ring-inset ${cls}`}><Clock className="size-3" />{overdue ? `Due ${relative(at)}` : `Due ${relative(at)}`}</span>;
}

function LessonCard({ l, highlight }: { l: PortalLesson; highlight?: boolean }) {
  const fmt = useFormat();
  const overdue = l.submission?.status === "OVERDUE";
  return (
    <Link to={`/portal/lessons/${l.id}`} className={`card card-hover group flex items-center gap-3.5 p-3.5 sm:gap-4 sm:p-4 ${highlight && overdue ? "border-red-200" : ""}`}>
      <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-line bg-surface py-1.5 leading-none shadow-xs">
        <span className="text-[10.5px] font-semibold text-red-500 uppercase">{fmt.month(l.startsAt)}</span>
        <span className="mt-0.5 text-lg font-semibold tabular-nums">{fmt.day(l.startsAt)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-fg">{l.title}</p>
        <p className="mt-0.5 truncate text-[13px] text-fg-muted">{fmt.weekday(l.startsAt)} · {fmt.time(l.startsAt)}{l.courseName ? ` · ${l.courseName}` : ""}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {l.submission ? <SubmissionBadge s={l.submission.status} /> : <LessonBadge s={l.status} />}
          {l.status === "COMPLETED" && l.submission && <LessonBadge s={l.status} />}
          {l.topicDeadline && l.status === "SCHEDULED" && l.submission && l.submission.status !== "APPROVED" && l.submission.status !== "SUBMITTED" && <DeadlinePill at={l.topicDeadline} overdue={overdue} />}
        </div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-fg-faint transition group-hover:translate-x-0.5 group-hover:text-fg-muted" />
    </Link>
  );
}

export function PortalLessonPage() {
  const { id = "" } = useParams();
  const q = usePortalLesson(id);
  const [editing, setEditing] = useState(false);
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <><ErrorState error={q.error} title="Lesson not available" /><div className="mt-4 text-center"><ButtonLink to="/portal">Back to my lessons</ButtonLink></div></>;
  return <PortalLessonView key={q.data.submission?.version ?? 0} d={q.data} editing={editing} setEditing={setEditing} />;
}

function PortalLessonView({ d, editing, setEditing }: { d: PortalLessonDetail; editing: boolean; setEditing: (v: boolean) => void }) {
  const fmt = useFormat();
  const { lesson: l, submission: s } = d;
  const hasContent = Boolean(s && s.version > 0 && s.title);
  const showEditor = d.canEdit && (editing || !hasContent);
  return (
    <>
      <PageHeader back={{ to: "/portal", label: "My lessons" }} eyebrow={l.courseName ?? "Lesson"} title={l.title}
        description={<span className="inline-flex flex-wrap items-center gap-2">{s ? <SubmissionBadge s={s.status} /> : <LessonBadge s={l.status} />}{s && s.version > 0 && <span className="text-[13px]">Version {s.version}</span>}</span>}
        actions={d.canEdit && hasContent && !editing ? <Button variant={s?.status === "REVISION_REQUESTED" ? "primary" : "secondary"} icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>{s?.status === "REVISION_REQUESTED" ? "Revise topic" : "Edit topic"}</Button> : undefined} />
      <div className="mb-5 space-y-2.5">
        {s?.status === "REVISION_REQUESTED" && <Notice tone="warn" icon={<RotateCcw />} title="Changes requested"><span className="whitespace-pre-line">{s.reviewComment}</span></Notice>}
        {s?.status === "APPROVED" && <Notice tone="success" icon={<CheckCircle2 />} title="Approved">{s.reviewComment ? <span className="whitespace-pre-line">{s.reviewComment}</span> : "Thanks — your topic is confirmed."}</Notice>}
        {s?.status === "OVERDUE" && <Notice tone="danger" title="Deadline passed">The deadline has passed. Please submit your topic as soon as possible.</Notice>}
        {s?.status === "SUBMITTED" && !editing && <Notice title="Waiting for review">Submitted {fmt.dateTime(s.submittedAt)}. The academy will review it soon. You can still make changes until it’s approved.</Notice>}
        {l.status === "COMPLETED" && <Notice>This lesson is completed. Topics can no longer be changed.</Notice>}
        {!s && l.status === "SCHEDULED" && <Notice>This lesson isn’t waiting for a topic from you right now.</Notice>}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0">
          {showEditor ? <PortalEditor d={d} onDone={() => setEditing(false)} canCancel={hasContent} /> : hasContent && s ? (
            <Card title="Your topic"><TopicContentView c={{ title: s.title ?? "", description: s.description ?? "", notes: s.notes ?? "", topics: s.topics, links: s.links }} /></Card>
          ) : <Card><EmptyState icon={<BookOpen className="size-5" />} title="No topic submitted" /></Card>}
          {s && s.events.length > 0 && <Card className="mt-5 lg:hidden" title="History" icon={<History className="size-4" />}><SubmissionHistory s={s} /></Card>}
        </div>
        <div className="order-first min-w-0 space-y-5 lg:order-none">
          <Card icon={<CalendarClock className="size-4" />} title="Lesson details">
            <dl className="space-y-2.5 text-[13.5px]">
              <Row label="Date">{fmt.weekday(l.startsAt)}, {fmt.date(l.startsAt)}</Row>
              <Row label="Time">{fmt.time(l.startsAt)}</Row>
              {l.studentGroup && <Row label="Group">{l.studentGroup}</Row>}
              <Row label="Topic due">{l.topicDeadline ? <span className={s?.status === "OVERDUE" ? "text-red-600" : ""}>{fmt.dateTime(l.topicDeadline)}</span> : "—"}</Row>
            </dl>
            {l.description && <p className="mt-4 border-t border-line pt-4 text-[13.5px] whitespace-pre-line text-fg">{l.description}</p>}
          </Card>
          {s && s.events.length > 0 && <Card className="hidden lg:block" title="History" icon={<History className="size-4" />}><SubmissionHistory s={s} /></Card>}
        </div>
      </div>
    </>
  );
}

function PortalEditor({ d, onDone, canCancel }: { d: PortalLessonDetail; onDone: () => void; canCancel: boolean }) {
  const s = d.submission;
  const toast = useToast();
  const invalidate = useInvalidate();
  const f = useForm({ draft: toDraft(s && s.version > 0 ? { title: s.title ?? "", description: s.description ?? "", notes: s.notes ?? "", topics: s.topics, links: s.links } : null) }, { guard: true });
  async function save() {
    const content = fromDraft(f.values.draft);
    const r = await f.submit(submissionContentSchema, content, () => api<PortalLessonDetail>(`/portal/lessons/${d.lesson.id}/submission`, { method: "PUT", body: content }));
    if (r) {
      await invalidate();
      toast.success(s && s.version > 0 ? "Your updated topic was submitted." : "Topic submitted. Thank you!");
      onDone();
    }
  }
  return (
    <form noValidate className="pb-28" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <FormError message={f.formError} />
      <TopicEditor value={f.values.draft} onChange={(fn) => f.update((v) => ({ ...v, draft: fn(v.draft) }))} errors={f.errors} onClearError={f.clearError} disabled={f.busy} />
      <StickyActions note={f.dirty ? "Unsaved changes" : d.lesson.topicDeadline ? `Due ${relative(d.lesson.topicDeadline)}` : undefined}>
        {canCancel && <Button variant="ghost" disabled={f.busy} onClick={() => { if (!f.dirty || window.confirm("Discard your unsaved changes?")) onDone(); }}>Cancel</Button>}
        <Button type="submit" variant="primary" loading={f.busy} icon={<Send className="size-4" />}>{s && s.version > 0 ? "Submit changes" : "Submit topic"}</Button>
      </StickyActions>
    </form>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><dt className="shrink-0 text-fg-muted">{label}</dt><dd className="min-w-0 text-right font-medium text-fg">{children}</dd></div>;
}

export function PortalAccountPage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader eyebrow="Account" title={user?.name ?? "Account"} description={<span className="inline-flex items-center gap-2">{user?.email}<Badge t="violet" dot={false}>Instructor</Badge></span>} />
      <Card title="Change password" icon={<KeyRound className="size-4" />}><ChangePasswordForm /></Card>
      <p className="mt-6 text-[13px] text-fg-muted">To change your name or email, contact the academy.</p>
    </>
  );
}
