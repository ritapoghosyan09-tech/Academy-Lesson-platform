import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Copy, History, Mail, Pencil, SearchX, Send, Trash2, UserPlus, Users } from "lucide-react";
import { INSTRUCTOR_STATUSES, INSTRUCTOR_STATUS_LABELS } from "@shared/enums";
import { instructorInputSchema } from "@shared/schemas";
import type { InstructorDetail, InstructorSummary } from "@shared/types";
import { api } from "@/api/client";
import { useInstructor, useInstructors, useInvalidate } from "@/api/hooks";
import { useFormat } from "@/lib/format";
import { useUrlFilters } from "@/lib/url";
import { Button, ButtonLink } from "@/components/ui/button";
import { Avatar, Badge, Card, DataTable, InstructorBadge, LessonBadge, PageHeader, Pagination, SearchInput, SubmissionBadge } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage, SkeletonRows, useToast } from "@/components/ui/feedback";
import { Field, FormError, StickyActions, Toggle, useForm } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";

const AccountBadge = ({ a }: { a: InstructorSummary["account"] }) => (a === "ACTIVE" ? <Badge t="green">Account active</Badge> : a === "INVITED" ? <Badge t="amber">Invited</Badge> : <Badge t="slate">No account</Badge>);

export function InstructorsPage() {
  const f = useUrlFilters(["q", "status"] as const);
  const q = useInstructors({ ...f.values, page: f.page, pageSize: 20 });
  const fmt = useFormat();
  const navigate = useNavigate();
  const filtered = Boolean(f.values.q || f.values.status);
  return (
    <>
      <PageHeader eyebrow="Manage" title="Instructors" description={q.data ? `${q.data.total} instructor${q.data.total === 1 ? "" : "s"}${filtered ? " match" : ""}` : " "} actions={<ButtonLink to="/instructors/new" variant="primary" icon={<UserPlus className="size-4" />}>Add instructor</ButtonLink>} />
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row">
        <SearchInput value={f.values.q} onChange={(v) => f.set({ q: v })} placeholder="Search by name, email or specialization…" />
        <select className="input sm:w-44" aria-label="Status" value={f.values.status} onChange={(e) => f.set({ status: e.target.value })}>
          <option value="">All statuses</option>
          {INSTRUCTOR_STATUSES.map((s) => <option key={s} value={s}>{INSTRUCTOR_STATUS_LABELS[s]}</option>)}
        </select>
      </div>
      {q.isLoading ? <SkeletonRows /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.items.length ? (
        <div className="card">
          {filtered ? <EmptyState icon={<SearchX className="size-5" />} title="No instructors match" /> : <EmptyState icon={<Users className="size-5" />} title="No instructors yet" action={<ButtonLink to="/instructors/new" variant="primary">Add instructor</ButtonLink>}>Each instructor gets an account to see their lessons and submit topics.</EmptyState>}
        </div>
      ) : (
        <>
          <DataTable rows={q.data!.items} rowKey={(i) => i.id} onRowClick={(i) => navigate(`/instructors/${i.id}`)}
            columns={[
              { header: "Instructor", cell: (i) => <div className="flex items-center gap-3"><Avatar name={i.fullName} /><div className="min-w-0"><Link to={`/instructors/${i.id}`} className="block truncate font-medium hover:text-brand-600">{i.fullName}</Link><p className="truncate text-[12.5px] text-fg-muted">{i.email}</p></div></div> },
              { header: "Specialization", width: "20%", cell: (i) => <span className="block truncate text-fg-muted">{i.specialization || <span className="text-fg-faint">—</span>}</span> },
              { header: "Upcoming", width: "96px", cell: (i) => <span className="text-fg tabular-nums">{i.upcomingLessons}</span> },
              { header: "Awaiting topic", width: "120px", cell: (i) => <span className={`tabular-nums ${i.pendingSubmissions ? "font-medium text-amber-700" : "text-fg-muted"}`}>{i.pendingSubmissions}</span> },
              { header: "Status", width: "230px", cell: (i) => <div className="flex flex-wrap gap-1.5"><InstructorBadge s={i.status} /><AccountBadge a={i.account} /></div> },
              { header: "Added", width: "124px", cell: (i) => <span className="text-[12.5px] whitespace-nowrap text-fg-muted">{fmt.date(i.createdAt)}</span> },
            ]}
            mobile={(i) => (
              <Link to={`/instructors/${i.id}`} className="flex items-start gap-3">
                <Avatar name={i.fullName} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{i.fullName}</p>
                  <p className="truncate text-[12.5px] text-fg-muted">{[i.specialization, i.email].filter(Boolean).join(" · ")}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5"><InstructorBadge s={i.status} /><AccountBadge a={i.account} /></div>
                </div>
              </Link>
            )}
          />
          <Pagination page={q.data!.page} pageCount={q.data!.pageCount} total={q.data!.total} onPage={(p) => f.set({ page: p })} />
        </>
      )}
    </>
  );
}

export function InstructorDetailPage() {
  const { id = "" } = useParams();
  const q = useInstructor(id);
  const fmt = useFormat();
  const toast = useToast();
  const invalidate = useInvalidate();
  const navigate = useNavigate();
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} title="Instructor not available" />;
  const i = q.data;
  const scheduledCount = i.lessons.filter((l) => l.status === "SCHEDULED").length;

  async function invite() {
    setBusy("invite");
    try {
      const r = await api<{ link: string }>(`/instructors/${id}/invite`, { method: "POST" });
      setLink(r.link);
      await invalidate();
      toast.success("Invitation sent.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader back={{ to: "/instructors", label: "Instructors" }} eyebrow={i.specialization ?? undefined} title={<span className="flex items-center gap-3"><Avatar name={i.fullName} className="size-10 text-[14px]" /><span className="min-w-0">{i.fullName}</span></span>}
        description={<span className="inline-flex flex-wrap items-center gap-2"><InstructorBadge s={i.status} /><AccountBadge a={i.account} /><a href={`mailto:${i.email}`} className="inline-flex items-center gap-1 text-[13px] text-fg-muted hover:text-fg"><Mail className="size-3.5" />{i.email}</a></span>}
        actions={<>
          {i.account !== "ACTIVE" && i.status === "ACTIVE" && <Button icon={<Send className="size-4" />} loading={busy === "invite"} onClick={invite}>{i.account === "INVITED" ? "Resend invitation" : "Send invitation"}</Button>}
          <ButtonLink to={`/instructors/${id}/edit`} icon={<Pencil className="size-4" />}>Edit</ButtonLink>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>Delete</Button>
        </>} />
      {i.status !== "ACTIVE" && <div className="mb-5"><Notice tone="warn">This instructor is inactive: they can’t sign in, can’t be assigned new lessons and receive no emails.</Notice></div>}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Mini label="Upcoming lessons" value={i.upcomingLessons} />
        <Mini label="Awaiting topic" value={i.pendingSubmissions} />
        <Mini label="Submissions" value={i.submissions.filter((s) => s.version > 0).length} />
        <Mini label="Added" value={fmt.date(i.createdAt)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Card title="Assigned lessons" padded={false}>
            {i.lessons.length === 0 ? <p className="px-5 py-5 text-sm text-fg-muted">No lessons assigned. <Link to="/lessons/new" className="link">Create one</Link></p> : (
              <ul className="divide-y divide-line">
                {i.lessons.map((l) => (
                  <li key={l.id}><Link to={`/lessons/${l.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-hover">
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{l.title}</p><p className="truncate text-[12.5px] text-fg-muted">{fmt.dateTime(l.startsAt)}</p></div>
                    {l.submission ? <SubmissionBadge s={l.submission.status} /> : <LessonBadge s={l.status} />}
                  </Link></li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Topic submission history" icon={<History className="size-4" />} padded={false}>
            {i.submissions.length === 0 ? <p className="px-5 py-5 text-sm text-fg-muted">No submissions yet.</p> : (
              <ul className="divide-y divide-line">
                {i.submissions.map((s) => (
                  <li key={s.id}><Link to={`/submissions/${s.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-hover">
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{s.title ?? <span className="text-fg-faint">No topic yet</span>}</p><p className="truncate text-[12.5px] text-fg-muted">{s.lesson.title} · {s.submittedAt ? `submitted ${fmt.date(s.submittedAt)}` : `due ${fmt.date(s.lesson.topicDeadline)}`}{s.version > 1 ? ` · v${s.version}` : ""}</p></div>
                    <SubmissionBadge s={s.status} />
                  </Link></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          <Card title="Biography">{i.bio ? <p className="text-sm leading-relaxed whitespace-pre-line text-fg">{i.bio}</p> : <p className="text-sm text-fg-muted">No biography.</p>}</Card>
          <Card title="Account">
            <p className="text-sm text-fg-muted">{i.account === "ACTIVE" ? "The instructor has set a password and can sign in to the instructor portal." : i.account === "INVITED" ? "An invitation was sent. The instructor hasn’t set a password yet (links are valid for 7 days)." : "No invitation has been sent yet."}</p>
          </Card>
        </div>
      </div>

      <Modal open={link !== null} onClose={() => setLink(null)} title="Invitation sent" footer={<Button onClick={() => setLink(null)}>Done</Button>}>
        <p className="mb-3 text-sm text-fg-muted">The invitation email is queued. You can also share this one-time link with {i.fullName} directly. It works once and expires in 7 days.</p>
        <div className="flex gap-2"><input readOnly className="input font-mono text-[12px]" value={link ?? ""} onFocus={(e) => e.target.select()} aria-label="Invitation link" />
          <Button icon={<Copy className="size-4" />} onClick={async () => { await navigator.clipboard.writeText(link ?? "").then(() => toast.success("Link copied."), () => toast.error("Copy failed — select the link and copy it manually.")); }}>Copy</Button></div>
      </Modal>
      <ConfirmDialog open={del} title={`Delete ${i.fullName}?`} confirmLabel="Delete instructor" busy={busy === "delete"} onCancel={() => setDel(false)} onConfirm={async () => {
        setBusy("delete");
        try {
          const r = await api<{ lessonsUnassigned: number; lessonsMovedToDraft: number }>(`/instructors/${id}`, { method: "DELETE" });
          await invalidate();
          toast.success(`Deleted ${i.fullName}.${r.lessonsMovedToDraft ? ` ${r.lessonsMovedToDraft} scheduled lesson${r.lessonsMovedToDraft === 1 ? " was" : "s were"} moved to Draft.` : ""}`);
          navigate("/instructors", { replace: true });
        } catch (e) {
          toast.error((e as Error).message);
          setBusy(null);
        }
      }}>
        <p>Their login account is removed and pending emails to them are cancelled. {i.lessons.length > 0 && <>Their <b className="text-fg">{i.lessons.length} lesson{i.lessons.length === 1 ? "" : "s"}</b> stay but become unassigned{scheduledCount ? <>, and {scheduledCount} scheduled one{scheduledCount === 1 ? "" : "s"} move back to Draft</> : null}. </>}Submission history is kept. This can’t be undone.</p>
      </ConfirmDialog>
    </>
  );
}

function Mini({ label, value }: { label: string; value: number | string }) {
  return <div className="card p-4"><p className="text-[13px] font-medium text-fg-muted">{label}</p><p className="mt-1.5 text-xl font-semibold tabular-nums text-fg">{value}</p></div>;
}

export function InstructorFormPage() {
  const { id } = useParams();
  const q = useInstructor(id ?? "");
  if (id && q.isLoading) return <SkeletonPage />;
  if (id && (q.isError || !q.data)) return <ErrorState error={q.error} title="Instructor not available" />;
  return <InstructorForm key={id ?? "new"} instructor={id ? q.data! : null} />;
}

function InstructorForm({ instructor }: { instructor: InstructorDetail | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const f = useForm({ fullName: instructor?.fullName ?? "", email: instructor?.email ?? "", specialization: instructor?.specialization ?? "", bio: instructor?.bio ?? "", status: instructor?.status ?? ("ACTIVE" as const), sendInvite: !instructor }, { guard: true });
  const v = f.values;
  async function save() {
    const res = await f.submit(instructorInputSchema, v, () => (instructor ? api<InstructorDetail>(`/instructors/${instructor.id}`, { method: "PATCH", body: v }) : api<InstructorDetail & { invited: boolean }>("/instructors", { body: v })));
    if (res) {
      await invalidate();
      toast.success(instructor ? "Instructor saved." : (res as { invited?: boolean }).invited ? `${v.fullName.trim()} added and invited.` : `${v.fullName.trim()} added.`);
      navigate(`/instructors/${res.id}`);
    }
  }
  return (
    <>
      <PageHeader back={instructor ? { to: `/instructors/${instructor.id}`, label: "Back to profile" } : { to: "/instructors", label: "Instructors" }} eyebrow={instructor ? "Edit instructor" : "Add"} title={instructor ? instructor.fullName : "New instructor"} />
      <form noValidate className="max-w-3xl pb-28" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        <div className="space-y-5">
          <Card title="Profile" description="Shown to administrators; the email is used for sign-in.">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="fullName" label="Full name" required error={f.errors.fullName} className="sm:col-span-2"><input id="fullName" className={f.cls("fullName")} maxLength={120} value={v.fullName} onChange={(e) => f.set("fullName", e.target.value)} {...f.props("fullName")} /></Field>
              <Field id="email" label="Email" required error={f.errors.email} hint="Used for sign-in and all notifications."><input id="email" type="email" className={f.cls("email")} maxLength={254} value={v.email} onChange={(e) => f.set("email", e.target.value)} {...f.props("email")} /></Field>
              <Field id="specialization" label="Specialization" error={f.errors.specialization} hint="Optional."><input id="specialization" className={f.cls("specialization")} maxLength={120} value={v.specialization} placeholder="e.g. Backend development" onChange={(e) => f.set("specialization", e.target.value)} {...f.props("specialization")} /></Field>
              <Field id="bio" label="Biography" error={f.errors.bio} className="sm:col-span-2"><textarea id="bio" rows={4} className={f.cls("bio", "[field-sizing:content] min-h-28")} maxLength={3000} value={v.bio} placeholder="Optional" onChange={(e) => f.set("bio", e.target.value)} {...f.props("bio")} /></Field>
            </div>
          </Card>
          <Card title="Status & access" description="Control whether this instructor can sign in and receive emails.">
            <div className="space-y-5">
              <Toggle id="status" checked={v.status === "ACTIVE"} onChange={(x) => f.set("status", x ? "ACTIVE" : "INACTIVE")} label="Active" description="Inactive instructors can’t sign in, can’t be assigned and receive no emails." />
              {!instructor && <Toggle id="sendInvite" checked={v.sendInvite && v.status === "ACTIVE"} disabled={v.status !== "ACTIVE"} onChange={(x) => f.set("sendInvite", x)} label="Email an account invitation" description="They’ll get a link to set a password and use the instructor portal." />}
            </div>
          </Card>
        </div>
        <StickyActions note={f.dirty ? "Unsaved changes" : undefined}>
          <Link to={instructor ? `/instructors/${instructor.id}` : "/instructors"} className="btn btn-ghost" onClick={(e) => { if (f.dirty && !window.confirm("Discard your unsaved changes?")) e.preventDefault(); }}>Cancel</Link>
          <Button type="submit" variant="primary" loading={f.busy}>{instructor ? "Save changes" : "Add instructor"}</Button>
        </StickyActions>
      </form>
    </>
  );
}
