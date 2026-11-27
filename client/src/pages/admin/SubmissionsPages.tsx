import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, ChevronDown, History, Inbox, MessageSquareWarning, Pencil, RotateCcw, SearchX, Trash2, Upload } from "lucide-react";
import { SUBMISSION_STATUSES, SUBMISSION_STATUS_LABELS, type SubmissionEventType, type SubmissionStatus } from "@shared/enums";
import { adminSubmissionCreateSchema, approveSchema, revisionSchema, submissionContentSchema } from "@shared/schemas";
import type { SubmissionDetail } from "@shared/types";
import { api } from "@/api/client";
import { useInstructorOptions, useInvalidate, useLesson, useLessonOptions, useSubmission, useSubmissionCounts, useSubmissions } from "@/api/hooks";
import { relative, useFormat } from "@/lib/format";
import { useUrlFilters } from "@/lib/url";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, DataTable, PageHeader, Pagination, SearchInput, SubmissionBadge, Tabs } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage, SkeletonRows, useToast } from "@/components/ui/feedback";
import { Field, FormError, StickyActions, useForm } from "@/components/ui/form";
import { ConfirmDialog, Dropdown, Modal } from "@/components/ui/overlay";
import { fromDraft, toDraft, TopicContentView, TopicEditor } from "@/components/forms/TopicEditor";

export function SubmissionsPage() {
  const f = useUrlFilters(["q", "status", "lessonId", "instructorId"] as const);
  const q = useSubmissions({ ...f.values, page: f.page, pageSize: 20 });
  const counts = useSubmissionCounts();
  const lessons = useLessonOptions();
  const inst = useInstructorOptions();
  const fmt = useFormat();
  const navigate = useNavigate();
  const status = (f.values.status || "ALL") as SubmissionStatus | "ALL";
  const filtered = Boolean(f.values.q || f.values.lessonId || f.values.instructorId);
  const total = counts.data ? Object.values(counts.data).reduce((a, b) => a + b, 0) : undefined;
  return (
    <>
      <PageHeader eyebrow="Review" title="Topic Submissions" description="Topics instructors submit for their lessons. Review, approve or ask for changes." />
      <Tabs value={status} onChange={(v) => f.set({ status: v === "ALL" ? null : v })} tabs={[
        { value: "ALL" as const, label: "All", count: total },
        ...SUBMISSION_STATUSES.map((s) => ({ value: s, label: SUBMISSION_STATUS_LABELS[s], count: counts.data?.[s], tone: s === "OVERDUE" ? ("danger" as const) : s === "SUBMITTED" ? ("warn" as const) : undefined })),
      ]} />
      <div className="mb-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <SearchInput value={f.values.q} onChange={(v) => f.set({ q: v })} placeholder="Search topic, lesson or instructor…" />
        <select className="input" aria-label="Lesson" value={f.values.lessonId} onChange={(e) => f.set({ lessonId: e.target.value })}>
          <option value="">All lessons</option>
          {lessons.data?.map((l) => <option key={l.id} value={l.id}>{l.title} ({fmt.date(l.startsAt)})</option>)}
        </select>
        <select className="input" aria-label="Instructor" value={f.values.instructorId} onChange={(e) => f.set({ instructorId: e.target.value })}>
          <option value="">All instructors</option>
          {inst.data?.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}
        </select>
        {filtered ? <Button variant="ghost" onClick={() => f.clear(["status"])}>Clear</Button> : <span className="hidden lg:block" />}
      </div>
      {q.isLoading ? <SkeletonRows /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.items.length ? (
        <div className="card">{filtered || f.values.status ? <EmptyState icon={<SearchX className="size-5" />} title="Nothing matches these filters" /> : <EmptyState icon={<Inbox className="size-5" />} title="No submissions yet" action={<ButtonLink to="/lessons/new" variant="primary">Schedule a lesson</ButtonLink>}>A submission is opened automatically when a lesson is scheduled with an instructor.</EmptyState>}</div>
      ) : (
        <>
          <DataTable rows={q.data!.items} rowKey={(s) => s.id} onRowClick={(s) => navigate(`/submissions/${s.id}`)}
            columns={[
              { header: "Topic", cell: (s) => <><Link to={`/submissions/${s.id}`} className="block truncate font-medium hover:text-brand-600">{s.title ?? <span className="text-fg-faint">Not submitted yet</span>}</Link><p className="truncate text-[12.5px] text-fg-muted">{s.lesson.title}</p></> },
              { header: "Instructor", width: "18%", cell: (s) => <span className="block truncate text-fg-muted">{s.instructor?.fullName ?? "—"}</span> },
              { header: "Deadline", width: "150px", cell: (s) => <><p className={`tabular-nums ${s.status === "OVERDUE" ? "font-medium text-red-600" : ""}`}>{fmt.date(s.lesson.topicDeadline)}</p><p className={`text-[12px] ${s.status === "OVERDUE" ? "text-red-600" : "text-fg-muted"}`}>{relative(s.lesson.topicDeadline)}</p></> },
              { header: "Submitted", width: "140px", cell: (s) => <span className="text-[13px] text-fg-muted">{s.submittedAt ? fmt.date(s.submittedAt) : "—"}{s.version > 1 ? <span className="ml-1 text-fg-faint">v{s.version}</span> : null}</span> },
              { header: "Status", width: "170px", cell: (s) => <SubmissionBadge s={s.status} /> },
            ]}
            mobile={(s) => (
              <Link to={`/submissions/${s.id}`} className="block">
                <div className="mb-2 flex items-center gap-2"><SubmissionBadge s={s.status} /><span className="ml-auto text-[12.5px] text-fg-muted">due {fmt.date(s.lesson.topicDeadline)}</span></div>
                <p className="font-medium">{s.title ?? <span className="text-fg-faint">Not submitted yet</span>}</p>
                <p className="mt-0.5 text-[13px] text-fg-muted">{s.lesson.title} · {s.instructor?.fullName ?? "—"}</p>
              </Link>
            )}
          />
          <Pagination page={q.data!.page} pageCount={q.data!.pageCount} total={q.data!.total} onPage={(p) => f.set({ page: p })} />
        </>
      )}
    </>
  );
}

const EVENT_LABEL: Record<SubmissionEventType, string> = {
  CREATED: "Waiting for topic", SUBMITTED: "Topic submitted", RESUBMITTED: "Topic resubmitted", APPROVED: "Approved", REVISION_REQUESTED: "Revision requested", MARKED_OVERDUE: "Marked overdue", REASSIGNED: "Reassigned to another instructor", EDITED_BY_ADMIN: "Edited by an administrator",
};

export function SubmissionHistory({ s }: { s: SubmissionDetail }) {
  const fmt = useFormat();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol className="relative space-y-5 border-l border-line pl-5">
      {s.events.map((e) => (
        <li key={e.id} className="relative">
          <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-surface ${e.type === "APPROVED" ? "bg-emerald-500" : e.type === "REVISION_REQUESTED" ? "bg-violet-500" : e.type === "MARKED_OVERDUE" ? "bg-red-500" : e.type.includes("SUBMITTED") ? "bg-brand-500" : "bg-gray-300"}`} />
          <p className="text-[13.5px] font-medium">{EVENT_LABEL[e.type]}{e.version > 0 && ["SUBMITTED", "RESUBMITTED", "APPROVED", "REVISION_REQUESTED"].includes(e.type) ? <span className="ml-1.5 text-fg-faint">v{e.version}</span> : null}</p>
          <p className="text-[12px] text-fg-muted">{fmt.dateTime(e.createdAt)}{e.actorName ? ` · ${e.actorName}` : ""}</p>
          {e.comment && <p className="mt-1.5 rounded-md border border-line bg-hover px-3 py-2 text-[13px] whitespace-pre-line text-fg">{e.comment}</p>}
          {e.snapshot && (
            <>
              <button className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-600 hover:text-brand-700" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                <ChevronDown className={`size-3.5 transition ${open === e.id ? "rotate-180" : ""}`} /> {open === e.id ? "Hide" : "Show"} this version
              </button>
              {open === e.id && <div className="mt-2 rounded-lg border border-line bg-surface p-4"><TopicContentView c={e.snapshot} /></div>}
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

export function SubmissionReviewPage() {
  const { id = "" } = useParams();
  const q = useSubmission(id);
  const fmt = useFormat();
  const toast = useToast();
  const invalidate = useInvalidate();
  const navigate = useNavigate();
  const [modal, setModal] = useState<"approve" | "revision" | "delete" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const f = useForm({ comment: "" });
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} title="Submission not available" />;
  const s = q.data;
  const hasContent = Boolean(s.version > 0 && s.title);

  async function review(kind: "approve" | "revision") {
    const res = await f.submit(kind === "approve" ? approveSchema : revisionSchema, f.values, () => api(`/submissions/${id}/${kind === "approve" ? "approve" : "request-revision"}`, { body: f.values }));
    if (res) {
      await invalidate();
      setModal(null);
      f.setValues({ comment: "" });
      toast.success(kind === "approve" ? "Topic approved. The instructor will be notified." : "Revision requested. The instructor will be notified.");
    }
  }

  return (
    <>
      <PageHeader back={{ to: "/submissions", label: "Topic Submissions" }} eyebrow={`Topic submission · ${s.lesson.title}`} title={s.title ?? "Waiting for the instructor’s topic"}
        description={<span className="inline-flex flex-wrap items-center gap-2"><SubmissionBadge s={s.status} />{s.version > 0 && <span className="text-[13px]">Version {s.version}</span>}</span>}
        actions={<>
          {s.status === "SUBMITTED" && <><Button variant="primary" icon={<CheckCircle2 className="size-4" />} onClick={() => setModal("approve")}>Approve</Button><Button icon={<MessageSquareWarning className="size-4" />} onClick={() => setModal("revision")}>Request revision</Button></>}
          {s.status === "APPROVED" && <Button icon={<MessageSquareWarning className="size-4" />} onClick={() => setModal("revision")}>Request revision</Button>}
          <Dropdown items={[
            s.status !== "APPROVED" && s.lesson.status === "SCHEDULED" && { label: "Record a submission", icon: <Upload className="size-4" />, onSelect: () => navigate(`/submissions/record?lessonId=${s.lesson.id}`) },
            hasContent && { label: "Edit submitted content", icon: <Pencil className="size-4" />, onSelect: () => navigate(`/submissions/${id}/edit`) },
            { label: "Open lesson", icon: <Inbox className="size-4" />, onSelect: () => navigate(`/lessons/${s.lesson.id}`) },
            { label: "Delete & reset", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setModal("delete") },
          ]} />
        </>} />
      {s.status === "SUBMITTED" && <div className="mb-5"><Notice tone="info" title="Ready for review">Submitted {fmt.dateTime(s.submittedAt)}{s.instructor ? ` by ${s.instructor.fullName}` : ""}. Approve it or ask for changes; the instructor is emailed either way.</Notice></div>}
      {s.status === "APPROVED" && <div className="mb-5"><Notice tone="success" title="Approved">{s.reviewedAt ? `Reviewed ${fmt.dateTime(s.reviewedAt)}.` : null} {s.reviewComment}</Notice></div>}
      {s.status === "REVISION_REQUESTED" && s.reviewComment && <div className="mb-5"><Notice tone="warn" icon={<RotateCcw />} title="Revision requested"><span className="whitespace-pre-line">{s.reviewComment}</span></Notice></div>}
      {s.status === "OVERDUE" && <div className="mb-5"><Notice tone="danger" title="Overdue">The deadline ({fmt.dateTime(s.lesson.topicDeadline)}) passed without a submission. The instructor can still submit late.</Notice></div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card title="Submitted topic">
            {hasContent ? <TopicContentView c={{ title: s.title ?? "", description: s.description ?? "", notes: s.notes ?? "", topics: s.topics, links: s.links }} /> : (
              <EmptyState icon={<Inbox className="size-5" />} title="Nothing submitted yet" action={s.lesson.status === "SCHEDULED" && <ButtonLink to={`/submissions/record?lessonId=${s.lesson.id}`} icon={<Upload className="size-4" />}>Record on the instructor’s behalf</ButtonLink>}>
                {s.instructor ? `${s.instructor.fullName} submits through the instructor portal. Topics are due ${relative(s.lesson.topicDeadline)}.` : "This lesson has no instructor."}
              </EmptyState>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          <Card title="Details">
            <dl className="space-y-2.5 text-[13.5px]">
              <Row label="Lesson"><Link className="link" to={`/lessons/${s.lesson.id}`}>{s.lesson.title}</Link></Row>
              <Row label="Lesson date">{fmt.dateTime(s.lesson.startsAt)}</Row>
              <Row label="Deadline"><span className={s.status === "OVERDUE" ? "text-red-600" : ""}>{fmt.dateTime(s.lesson.topicDeadline)}</span></Row>
              <Row label="Instructor">{s.instructor ? <Link className="link" to={`/instructors/${s.instructor.id}`}>{s.instructor.fullName}</Link> : "—"}</Row>
              <Row label="Submitted">{s.submittedAt ? fmt.dateTime(s.submittedAt) : "—"}</Row>
              <Row label="Reviewed">{s.reviewedAt ? fmt.dateTime(s.reviewedAt) : "—"}</Row>
            </dl>
          </Card>
          <Card title="History" icon={<History className="size-4" />}><SubmissionHistory s={s} /></Card>
        </div>
      </div>

      <Modal open={modal === "approve" || modal === "revision"} onClose={() => setModal(null)} busy={f.busy} title={modal === "approve" ? "Approve this topic" : "Request a revision"}
        footer={<><Button onClick={() => setModal(null)} disabled={f.busy}>Cancel</Button><Button variant="primary" loading={f.busy} onClick={() => review(modal === "approve" ? "approve" : "revision")}>{modal === "approve" ? "Approve" : "Request revision"}</Button></>}>
        <FormError message={f.formError} />
        <Field id="comment" label={modal === "approve" ? "Comment for the instructor (optional)" : "What should change?"} required={modal === "revision"} error={f.errors.comment} hint="Included in the email to the instructor.">
          <textarea id="comment" rows={4} className={f.cls("comment", "[field-sizing:content] min-h-28")} maxLength={2000} value={f.values.comment} onChange={(e) => f.set("comment", e.target.value)} {...f.props("comment")} />
        </Field>
      </Modal>
      <ConfirmDialog open={modal === "delete"} title="Delete this submission?" confirmLabel="Delete & reset" busy={deleting} onCancel={() => setModal(null)} onConfirm={async () => {
        setDeleting(true);
        try {
          await api(`/submissions/${id}`, { method: "DELETE" });
          await invalidate();
          toast.success("Submission deleted.");
          navigate(`/lessons/${s.lesson.id}`, { replace: true });
        } catch (e) {
          toast.error((e as Error).message);
          setDeleting(false);
        }
      }}>
        <p>The submitted content and its whole review history are permanently deleted. If the lesson is still scheduled, a fresh <i>Pending</i> submission is opened and reminders resume.</p>
      </ConfirmDialog>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><dt className="shrink-0 text-fg-muted">{label}</dt><dd className="min-w-0 truncate text-right font-medium text-fg">{children}</dd></div>;
}

/** /submissions/record?lessonId=… (record on behalf) and /submissions/:id/edit (edit submitted content). */
export function SubmissionEditPage({ mode }: { mode: "record" | "edit" }) {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const lessonId = params.get("lessonId") ?? "";
  const sub = useSubmission(mode === "edit" ? id : "");
  const lesson = useLesson(mode === "record" ? lessonId : sub.data?.lesson.id ?? "");
  if ((mode === "edit" && sub.isLoading) || lesson.isLoading) return <SkeletonPage />;
  if (mode === "edit" && (sub.isError || !sub.data)) return <ErrorState error={sub.error} title="Submission not available" />;
  if (mode === "record" && (lesson.isError || !lesson.data)) return <ErrorState error={lesson.error} title="Lesson not available" />;
  return <SubmissionEditor key={mode + (id || lessonId)} mode={mode} submission={sub.data ?? null} lessonTitle={lesson.data?.title ?? sub.data?.lesson.title ?? ""} lessonId={lesson.data?.id ?? sub.data!.lesson.id} instructorName={lesson.data?.instructor?.fullName ?? sub.data?.instructor?.fullName ?? null} />;
}

function SubmissionEditor({ mode, submission, lessonId, lessonTitle, instructorName }: { mode: "record" | "edit"; submission: SubmissionDetail | null; lessonId: string; lessonTitle: string; instructorName: string | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const f = useForm({ draft: toDraft(submission && submission.version > 0 ? { title: submission.title ?? "", description: submission.description ?? "", notes: submission.notes ?? "", topics: submission.topics, links: submission.links } : null) }, { guard: true });
  async function save() {
    const content = fromDraft(f.values.draft);
    const res = await f.submit(mode === "record" ? adminSubmissionCreateSchema : submissionContentSchema, mode === "record" ? { lessonId, ...content } : content, () =>
      mode === "record" ? api<SubmissionDetail>("/submissions", { body: { lessonId, ...content } }) : api<SubmissionDetail>(`/submissions/${submission!.id}`, { method: "PATCH", body: content }));
    if (res) {
      await invalidate();
      toast.success(mode === "record" ? "Submission recorded." : "Submission updated.");
      navigate(`/submissions/${res.id}`);
    }
  }
  return (
    <>
      <PageHeader back={submission ? { to: `/submissions/${submission.id}`, label: "Back to submission" } : { to: `/lessons/${lessonId}`, label: "Back to lesson" }} eyebrow={mode === "record" ? "Record on behalf of the instructor" : "Edit submitted content"} title={lessonTitle} description={instructorName ? `Instructor: ${instructorName}` : undefined} />
      {mode === "record" && <div className="mb-5"><Notice>Use this when the instructor sent their topic another way (e.g. by email). It counts as their submission and stops reminders.</Notice></div>}
      <form noValidate className="max-w-4xl pb-28" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        <TopicEditor value={f.values.draft} onChange={(fn) => f.update((v) => ({ ...v, draft: fn(v.draft) }))} errors={f.errors} onClearError={f.clearError} />
        <StickyActions note={f.dirty ? "Unsaved changes" : undefined}>
          <Link to={submission ? `/submissions/${submission.id}` : `/lessons/${lessonId}`} className="btn btn-ghost" onClick={(e) => { if (f.dirty && !window.confirm("Discard your unsaved changes?")) e.preventDefault(); }}>Cancel</Link>
          <Button type="submit" variant="primary" loading={f.busy}>{mode === "record" ? "Record submission" : "Save changes"}</Button>
        </StickyActions>
      </form>
    </>
  );
}
