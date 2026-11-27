import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlarmClock, CalendarDays, CalendarPlus, ExternalLink, FileText, Inbox, Layers, Pencil, SearchX, Trash2, User } from "lucide-react";
import { LESSON_STATUSES, LESSON_STATUS_LABELS, NOTIFICATION_TYPE_LABELS, type LessonStatus } from "@shared/enums";
import { lessonInputSchema, utcToZonedLocal, type LessonFormValues } from "@shared/index";
import type { LessonDetail, LessonSummary } from "@shared/types";
import { api } from "@/api/client";
import { useGroupOptions, useInstructorOptions, useInvalidate, useLesson, useLessons, useNotifications } from "@/api/hooks";
import { InstructorSelect } from "@/components/forms/InstructorSelect";
import { useConfig } from "@/lib/auth";
import { relative, useFormat } from "@/lib/format";
import { useUrlFilters } from "@/lib/url";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, DataTable, LessonBadge, NotificationBadge, PageHeader, Pagination, SearchInput, SubmissionBadge, Tabs } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage, SkeletonRows, useToast } from "@/components/ui/feedback";
import { Field, FormError, StickyActions, useForm } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/overlay";

// ---------- list ----------
export function LessonsPage() {
  const f = useUrlFilters(["q", "status", "instructorId", "groupId", "from", "to", "when", "sort"] as const);
  const when = (f.values.when || "upcoming") as "upcoming" | "past" | "all";
  const query = { ...f.values, when, page: f.page, pageSize: 20 };
  const q = useLessons(query);
  const inst = useInstructorOptions();
  const groups = useGroupOptions();
  const fmt = useFormat();
  const navigate = useNavigate();
  const filtered = Boolean(f.values.q || f.values.status || f.values.instructorId || f.values.groupId || f.values.from || f.values.to);

  return (
    <>
      <PageHeader eyebrow="Manage" title="Lessons" description={q.data ? `${q.data.total} ${when === "all" ? "" : when + " "}lesson${q.data.total === 1 ? "" : "s"}${filtered ? " match your filters" : ""}` : " "} actions={<ButtonLink to="/lessons/new" variant="primary" icon={<CalendarPlus className="size-4" />}>Create lesson</ButtonLink>} />
      <Tabs value={when} onChange={(v) => f.set({ when: v === "upcoming" ? null : v })} tabs={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past" }, { value: "all", label: "All" }]} />
      <div className="mb-4 flex flex-col gap-2.5 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1"><SearchInput value={f.values.q} onChange={(v) => f.set({ q: v })} placeholder="Search by title, course, group or instructor…" /></div>
        <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-wrap md:items-center xl:flex-nowrap">
          <select className="input md:w-36" aria-label="Status" value={f.values.status} onChange={(e) => f.set({ status: e.target.value })}>
            <option value="">All statuses</option>
            {LESSON_STATUSES.map((s) => <option key={s} value={s}>{LESSON_STATUS_LABELS[s]}</option>)}
          </select>
          <select className="input md:w-40" aria-label="Group" value={f.values.groupId} onChange={(e) => f.set({ groupId: e.target.value })}>
            <option value="">All groups</option>
            {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select className="input md:w-44" aria-label="Instructor" value={f.values.instructorId} onChange={(e) => f.set({ instructorId: e.target.value })}>
            <option value="">All instructors</option>
            {inst.data?.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}
          </select>
          <DateRange from={f.values.from} to={f.values.to} onChange={(from, to) => f.set({ from, to })} />
          <select className="input md:w-44" aria-label="Sort" value={f.values.sort} onChange={(e) => f.set({ sort: e.target.value })}>
            <option value="">{when === "past" ? "Newest first" : "Soonest first"}</option>
            <option value="date_desc">Date (newest first)</option>
            <option value="date_asc">Date (oldest first)</option>
            <option value="updated">Recently updated</option>
          </select>
          {(filtered || f.values.sort) && <Button variant="ghost" onClick={() => f.clear(["when"])}>Clear</Button>}
        </div>
      </div>
      {q.isLoading ? <SkeletonRows /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.items.length ? (
        <div className="card">
          {filtered ? <EmptyState icon={<SearchX className="size-5" />} title="No lessons match these filters">Try another search or widen the date range.</EmptyState> : (
            <EmptyState icon={<CalendarDays className="size-5" />} title={when === "past" ? "No past lessons" : when === "all" ? "No lessons yet" : "No upcoming lessons"} action={<ButtonLink to="/lessons/new" variant="primary">Create lesson</ButtonLink>}>Create a lesson, assign an instructor and set the topic deadline.</EmptyState>
          )}
        </div>
      ) : (
        <>
          <DataTable rows={q.data!.items} rowKey={(l) => l.id} onRowClick={(l) => navigate(`/lessons/${l.id}`)}
            columns={[
              { header: "Date", width: "132px", cell: (l) => l.startsAt ? <><p className="font-medium whitespace-nowrap tabular-nums">{fmt.date(l.startsAt)}</p><p className="text-[12.5px] text-fg-muted tabular-nums">{fmt.time(l.startsAt)}</p></> : <span className="text-[13px] text-fg-muted">Not scheduled</span> },
              { header: "Lesson", cell: (l) => <><Link to={`/lessons/${l.id}`} className="block truncate font-medium hover:text-brand-600">{l.title}</Link><p className="truncate text-[12.5px] text-fg-muted">{[l.group?.name, l.courseName, l.studentGroup].filter(Boolean).join(" · ") || "—"}</p></> },
              { header: "Instructor", width: "18%", cell: (l) => <span className="block truncate text-fg-muted">{l.instructor?.fullName ?? <span className="text-fg-faint">Unassigned</span>}</span> },
              { header: "Topic", width: "170px", cell: (l) => <TopicCell l={l} /> },
              { header: "Status", width: "120px", cell: (l) => <LessonBadge s={l.status} /> },
            ]}
            mobile={(l) => (
              <Link to={`/lessons/${l.id}`} className="block">
                <div className="mb-2 flex items-center gap-2"><LessonBadge s={l.status} /><span className="ml-auto text-[12.5px] text-fg-muted tabular-nums">{fmt.lessonDate(l.startsAt)}</span></div>
                <p className="font-medium">{l.title}</p>
                <p className="mt-0.5 text-[13px] text-fg-muted">{[l.group?.name, l.instructor?.fullName ?? "Unassigned", l.courseName].filter(Boolean).join(" · ")}</p>
                <div className="mt-2"><TopicCell l={l} /></div>
              </Link>
            )}
          />
          <Pagination page={q.data!.page} pageCount={q.data!.pageCount} total={q.data!.total} onPage={(p) => f.set({ page: p })} />
        </>
      )}
    </>
  );
}

function TopicCell({ l }: { l: LessonSummary }) {
  if (l.submission) return <SubmissionBadge s={l.submission.status} />;
  return <span className="text-[12.5px] text-fg-muted">{l.status === "DRAFT" ? "Not tracked (draft)" : "—"}</span>;
}

/** Compact from–to date filter in one control. */
function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const cls = "h-full w-full min-w-0 bg-transparent text-sm text-fg outline-none [&::-webkit-datetime-edit]:py-0 invalid:text-fg-faint";
  return (
    <div className="col-span-2 flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 shadow-xs transition hover:border-line-strong focus-within:border-brand-500 focus-within:ring-[3px] focus-within:ring-brand-500/15 md:w-[300px]">
      <CalendarDays className="size-4 shrink-0 text-fg-faint" />
      <input type="date" className={cls} aria-label="Lesson date from" value={from} max={to || undefined} onChange={(e) => onChange(e.target.value, to)} />
      <span className="text-fg-faint">–</span>
      <input type="date" className={cls} aria-label="Lesson date to" value={to} min={from || undefined} onChange={(e) => onChange(from, e.target.value)} />
    </div>
  );
}

// ---------- details ----------
export function LessonDetailPage() {
  const { id = "" } = useParams();
  const q = useLesson(id);
  const notifs = useNotifications({ lessonId: id, pageSize: 50, view: "all" });
  const fmt = useFormat();
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} title="Lesson not available" />;
  const l = q.data;
  const now = new Date();
  const overdue = l.submission?.status === "OVERDUE";

  return (
    <>
      <PageHeader back={l.group ? { to: `/groups/${l.group.id}`, label: l.group.name } : { to: "/lessons", label: "Lessons" }} eyebrow={[l.group?.name, l.courseName].filter(Boolean).join(" · ") || "Lesson"} title={l.title}
        description={<span className="inline-flex flex-wrap items-center gap-2"><LessonBadge s={l.status} />{l.submission && <SubmissionBadge s={l.submission.status} />}</span>}
        actions={<>
          <ButtonLink to={`/lessons/${id}/edit`} icon={<Pencil className="size-4" />}>Edit</ButtonLink>
          {l.submission && <ButtonLink to={`/submissions/${l.submission.id}`} variant="primary" icon={<Inbox className="size-4" />}>{l.submission.status === "SUBMITTED" ? "Review topic" : "View submission"}</ButtonLink>}
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>Delete</Button>
        </>} />
      {overdue && <div className="mb-5"><Notice tone="danger">The topic deadline passed {relative(l.topicDeadline, now)} without a submission.</Notice></div>}
      {l.status === "DRAFT" && <div className="mb-5"><Notice>This lesson is a draft: the instructor isn’t notified and no topic is requested until you set it to <b>Scheduled</b>.</Notice></div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card>
            <dl className="grid gap-5 sm:grid-cols-2">
              <Info icon={<CalendarDays className="size-4" />} label="Date and time">{l.startsAt ? <>{fmt.dateTime(l.startsAt)}<span className="block text-[12.5px] font-normal text-fg-muted">{relative(l.startsAt, now)}</span></> : <span className="text-fg-muted">Not scheduled yet</span>}</Info>
              <Info icon={<AlarmClock className="size-4" />} label="Topic deadline">{l.topicDeadline ? <>{fmt.dateTime(l.topicDeadline)}<span className={`block text-[12.5px] font-normal ${overdue ? "text-red-600" : "text-fg-muted"}`}>{relative(l.topicDeadline, now)}</span></> : <span className="text-fg-faint">Not set</span>}</Info>
              <Info icon={<User className="size-4" />} label="Instructor"><InstructorSelect lesson={l} className="mt-1 max-w-64" />{l.instructor && <Link className="link mt-1 block truncate text-[12.5px] font-normal" to={`/instructors/${l.instructor.id}`}>{l.instructor.email}</Link>}</Info>
              <Info icon={<Layers className="size-4" />} label="Group">{l.group ? <Link className="link" to={`/groups/${l.group.id}`}>{l.group.name}</Link> : <span className="text-fg-muted">No group</span>}{(l.courseName || l.studentGroup) && <span className="block truncate text-[12.5px] font-normal text-fg-muted">{[l.courseName, l.studentGroup].filter(Boolean).join(" · ")}</span>}</Info>
            </dl>
            {l.description && <div className="mt-5 border-t border-line pt-5"><p className="section-title mb-2">Description</p><p className="text-sm leading-relaxed whitespace-pre-line text-fg">{l.description}</p></div>}
          </Card>
        </div>
        <Card title="Emails for this lesson" icon={<FileText className="size-4" />} padded={false} action={<Link to={`/notifications?lessonId=${id}`} className="link inline-flex items-center gap-1 text-[13px]">Manage <ExternalLink className="size-3" /></Link>}>
          {notifs.isLoading ? <div className="p-5"><div className="skeleton h-24" /></div> : !notifs.data?.items.length ? <p className="px-5 py-5 text-sm text-fg-muted">{l.status === "SCHEDULED" ? "No emails yet." : "Emails start when the lesson is scheduled with an instructor."}</p> : (
            <ul className="divide-y divide-line">
              {notifs.data.items.map((n) => (
                <li key={n.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{NOTIFICATION_TYPE_LABELS[n.type]}</p>
                    <p className="truncate text-[12px] text-fg-muted">{fmt.dateTime(n.sentAt ?? n.scheduledFor)}{n.cancelReason ? ` · ${n.cancelReason.replace(/^Auto: /, "")}` : ""}</p>
                  </div>
                  <NotificationBadge s={n.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <ConfirmDialog open={del} title="Delete this lesson?" confirmLabel="Delete lesson" busy={busy} onCancel={() => setDel(false)} onConfirm={async () => {
        setBusy(true);
        try {
          await api(`/lessons/${id}`, { method: "DELETE" });
          toast.success(`Deleted “${l.title}”.`);
          await invalidate();
          navigate("/lessons", { replace: true });
        } catch (e) {
          toast.error((e as Error).message);
          setBusy(false);
        }
      }}>
        <p><b className="text-fg">“{l.title}”</b>, its topic submission and review history, and its scheduled emails will be permanently deleted. Already-sent email history is kept.</p>
      </ConfirmDialog>
    </>
  );
}

function Info({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-hover text-fg-muted">{icon}</span>
      <div className="min-w-0"><dt className="text-[12.5px] text-fg-muted">{label}</dt><dd className="mt-0.5 text-sm font-medium text-fg">{children}</dd></div>
    </div>
  );
}

// ---------- create / edit ----------
function shiftDays(local: string, days: number) {
  const d = new Date(`${local}:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 16);
}

export function LessonFormPage() {
  const { id } = useParams();
  const q = useLesson(id ?? "");
  if (id && q.isLoading) return <SkeletonPage />;
  if (id && (q.isError || !q.data)) return <ErrorState error={q.error} title="Lesson not available" />;
  return <LessonForm key={id ?? "new"} lesson={id ? q.data! : null} />;
}

function LessonForm({ lesson }: { lesson: LessonDetail | null }) {
  const config = useConfig();
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const inst = useInstructorOptions();
  const groups = useGroupOptions();
  const [params] = useSearchParams();
  const presetGroup = params.get("groupId") ?? "";
  const initial = useMemo<LessonFormValues & { deadlineTouched: boolean }>(() => {
    if (lesson) return {
      title: lesson.title, courseName: lesson.courseName ?? "", studentGroup: lesson.studentGroup ?? "", description: lesson.description ?? "", groupId: lesson.group?.id ?? "",
      instructorId: lesson.instructor?.id ?? "", startsAt: lesson.startsAt ? utcToZonedLocal(lesson.startsAt, config.timeZone) : "", topicDeadline: lesson.topicDeadline ? utcToZonedLocal(lesson.topicDeadline, config.timeZone) : "", status: lesson.status, deadlineTouched: true,
    };
    // Adding a lesson to a group starts as an undated draft; nothing is pre-filled that the admin didn't choose.
    if (presetGroup) return { title: "", courseName: "", studentGroup: "", description: "", groupId: presetGroup, instructorId: "", startsAt: "", topicDeadline: "", status: "DRAFT", deadlineTouched: false };
    const start = `${utcToZonedLocal(new Date(Date.now() + 7 * 86_400_000), config.timeZone).slice(0, 10)}T18:00`;
    return { title: "", courseName: "", studentGroup: "", description: "", groupId: "", instructorId: "", startsAt: start, topicDeadline: shiftDays(start, config.defaultDeadlineDays), status: "SCHEDULED", deadlineTouched: false };
  }, [lesson, config, presetGroup]);
  const f = useForm(initial, { guard: true });
  const v = f.values;
  const dateRequired = v.status === "SCHEDULED" || v.status === "COMPLETED";
  const active = inst.data?.filter((i) => i.status === "ACTIVE" || i.id === lesson?.instructor?.id) ?? [];

  async function save() {
    const { deadlineTouched: _t, ...payload } = v;
    void _t;
    const res = await f.submit(lessonInputSchema, payload, () => (lesson ? api<LessonDetail>(`/lessons/${lesson.id}`, { method: "PATCH", body: payload }) : api<LessonDetail>("/lessons", { body: payload })));
    if (res) {
      await invalidate();
      toast.success(lesson ? "Lesson saved." : v.status === "SCHEDULED" ? "Lesson scheduled. The instructor will get an email shortly." : "Lesson saved as draft.");
      navigate(`/lessons/${res.id}`);
    }
  }

  return (
    <>
      <PageHeader back={lesson ? { to: `/lessons/${lesson.id}`, label: "Back to lesson" } : presetGroup ? { to: `/groups/${presetGroup}`, label: "Back to group" } : { to: "/lessons", label: "Lessons" }} eyebrow={lesson ? "Edit lesson" : "Create"} title={lesson ? lesson.title : "New lesson"} />
      <form noValidate className="pb-28" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        {inst.data && inst.data.length === 0 && <div className="mb-5"><Notice tone="warn">Add an instructor before scheduling lessons. <Link to="/instructors/new" className="font-medium underline underline-offset-2">Add instructor</Link></Notice></div>}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start">
          <div className="min-w-0 space-y-5">
            <Card title="Lesson details" description="What the lesson is and who it’s for.">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="title" label="Lesson title" required error={f.errors.title} className="sm:col-span-2">
                  <input id="title" className={f.cls("title", "font-medium")} maxLength={200} value={v.title} placeholder="e.g. REST API design" onChange={(e) => f.set("title", e.target.value)} {...f.props("title")} />
                </Field>
                <Field id="groupId" label="Group" error={f.errors.groupId} className="sm:col-span-2" hint={groups.data && groups.data.length === 0 ? <Link to="/groups" className="link">Create a group</Link> : undefined}>
                  <select id="groupId" className={f.cls("groupId")} value={v.groupId ?? ""} onChange={(e) => f.set("groupId", e.target.value)} {...f.props("groupId")}>
                    <option value="">No group</option>
                    {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </Field>
                <Field id="courseName" label="Course" error={f.errors.courseName}><input id="courseName" className={f.cls("courseName")} maxLength={120} value={v.courseName} placeholder="Optional" onChange={(e) => f.set("courseName", e.target.value)} {...f.props("courseName")} /></Field>
                <Field id="studentGroup" label="Student group" error={f.errors.studentGroup}><input id="studentGroup" className={f.cls("studentGroup")} maxLength={120} value={v.studentGroup} placeholder="Optional" onChange={(e) => f.set("studentGroup", e.target.value)} {...f.props("studentGroup")} /></Field>
                <Field id="description" label="Description" error={f.errors.description} className="sm:col-span-2">
                  <textarea id="description" rows={4} className={f.cls("description", "[field-sizing:content] min-h-28 leading-relaxed")} maxLength={5000} value={v.description} placeholder="What the lesson is about, expectations for the instructor…" onChange={(e) => f.set("description", e.target.value)} {...f.props("description")} />
                </Field>
              </div>
            </Card>
            <Card title="Schedule & instructor" description={`Times are in ${config.timeZone.replace(/_/g, " ")}.`}>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="instructorId" label="Instructor" required={v.status === "SCHEDULED"} error={f.errors.instructorId} className="sm:col-span-2" hint={<Link to="/instructors/new" className="link">+ Add a new instructor</Link>}>
                  <select id="instructorId" className={f.cls("instructorId")} value={v.instructorId ?? ""} onChange={(e) => f.set("instructorId", e.target.value)} {...f.props("instructorId")}>
                    <option value="">Unassigned</option>
                    {active.map((i) => <option key={i.id} value={i.id}>{i.fullName}{i.specialization ? ` — ${i.specialization}` : ""}{i.status !== "ACTIVE" ? " (inactive)" : ""}</option>)}
                  </select>
                </Field>
                <Field id="startsAt" label="Lesson date and time" required={dateRequired} error={f.errors.startsAt} hint={!dateRequired ? "Optional for drafts — leave empty until the date is confirmed." : undefined}>
                  <input id="startsAt" type="datetime-local" className={f.cls("startsAt")} value={v.startsAt} onChange={(e) => { const x = e.target.value; f.set("startsAt", x); if (!v.deadlineTouched && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x)) f.set("topicDeadline", shiftDays(x, config.defaultDeadlineDays)); }} {...f.props("startsAt")} />
                </Field>
                <Field id="topicDeadline" label="Topic submission deadline" required={v.status === "SCHEDULED"} error={f.errors.topicDeadline} hint={!v.deadlineTouched ? `Defaults to ${config.defaultDeadlineDays} day${config.defaultDeadlineDays === 1 ? "" : "s"} before the lesson.` : undefined}>
                  <input id="topicDeadline" type="datetime-local" className={f.cls("topicDeadline")} value={v.topicDeadline ?? ""} max={v.startsAt || undefined} onChange={(e) => { f.set("topicDeadline", e.target.value); f.set("deadlineTouched", true); }} {...f.props("topicDeadline")} />
                </Field>
              </div>
            </Card>
          </div>
          <aside>
            <Card title="Status" className="xl:sticky xl:top-20">
              <div className="space-y-2" role="radiogroup" aria-label="Lesson status">
                {LESSON_STATUSES.map((s: LessonStatus) => (
                  <label key={s} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${v.status === s ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-line hover:border-line-strong hover:bg-hover"}`}>
                    <input type="radio" name="status" className="mt-0.5 size-4 accent-[#3563e9]" checked={v.status === s} onChange={() => f.set("status", s)} />
                    <span><span className="block text-sm font-medium text-fg">{LESSON_STATUS_LABELS[s]}</span><span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{STATUS_HINT[s]}</span></span>
                  </label>
                ))}
              </div>
            </Card>
          </aside>
        </div>
        <StickyActions note={f.dirty ? "Unsaved changes" : undefined}>
          <Link to={lesson ? `/lessons/${lesson.id}` : "/lessons"} className="btn btn-ghost" onClick={(e) => { if (f.dirty && !window.confirm("Discard your unsaved changes?")) e.preventDefault(); }}>Cancel</Link>
          <Button type="submit" variant="primary" loading={f.busy}>{lesson ? "Save changes" : v.status === "SCHEDULED" ? "Schedule lesson" : "Create lesson"}</Button>
        </StickyActions>
      </form>
    </>
  );
}

const STATUS_HINT: Record<LessonStatus, string> = {
  DRAFT: "Planning only. No emails, no topic requested.",
  SCHEDULED: "Instructor is notified and asked for a topic; reminders run until the deadline.",
  COMPLETED: "Lesson took place. Reminders stop.",
  CANCELLED: "Lesson won’t happen. Pending reminders are cancelled.",
};

