import { useState } from "react";
import { Link } from "react-router-dom";
import { Ban, BellRing, CalendarClock, Eye, MailPlus, RefreshCw, SearchX, Trash2 } from "lucide-react";
import { NOTIFICATION_STATUSES, NOTIFICATION_STATUS_LABELS, NOTIFICATION_TYPES, NOTIFICATION_TYPE_LABELS } from "@shared/enums";
import { notificationCreateSchema, notificationUpdateSchema } from "@shared/schemas";
import { utcToZonedLocal } from "@shared/time";
import type { NotificationItem } from "@shared/types";
import { api } from "@/api/client";
import { useEmailStatus, useInstructorOptions, useInvalidate, useLessonOptions, useNotification, useNotifications } from "@/api/hooks";
import { useConfig } from "@/lib/auth";
import { relative, useFormat } from "@/lib/format";
import { useUrlFilters } from "@/lib/url";
import { Button } from "@/components/ui/button";
import { DataTable, NotificationBadge, PageHeader, Pagination, Tabs } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonRows, Spinner, useToast } from "@/components/ui/feedback";
import { Field, FormError, useForm } from "@/components/ui/form";
import { ConfirmDialog, Dropdown, Modal } from "@/components/ui/overlay";

type View = "scheduled" | "history" | "all";

const DELIVERY = [
  { s: "SCHEDULED", label: "Scheduled", dot: "bg-brand-500" },
  { s: "SENT", label: "Delivered", dot: "bg-emerald-500" },
  { s: "LOGGED", label: "Logged (dev mode)", dot: "bg-amber-400" },
  { s: "FAILED", label: "Failed", dot: "bg-red-500" },
  { s: "CANCELLED", label: "Cancelled", dot: "bg-gray-400" },
] as const;

export function NotificationsPage() {
  const f = useUrlFilters(["view", "status", "type", "instructorId", "lessonId"] as const);
  const view = (f.values.view || "scheduled") as View;
  const q = useNotifications({ view, status: f.values.status, type: f.values.type, instructorId: f.values.instructorId, lessonId: f.values.lessonId, page: f.page, pageSize: 25 });
  const inst = useInstructorOptions();
  const email = useEmailStatus();
  const fmt = useFormat();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [preview, setPreview] = useState<string | null>(null);
  const [edit, setEdit] = useState<NotificationItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "cancel" | "delete"; n: NotificationItem } | null>(null);
  const [busy, setBusy] = useState(false);
  const counts = q.data?.counts;
  const scheduledCount = counts ? counts.SCHEDULED + counts.SENDING : undefined;
  const historyCount = counts ? counts.SENT + counts.LOGGED + counts.FAILED + counts.CANCELLED : undefined;
  const statusOptions = NOTIFICATION_STATUSES.filter((s) => (view === "scheduled" ? ["SCHEDULED", "SENDING"] : view === "history" ? ["SENT", "LOGGED", "FAILED", "CANCELLED"] : NOTIFICATION_STATUSES).includes(s));
  const filtered = Boolean(f.values.status || f.values.type || f.values.instructorId || f.values.lessonId);

  async function act(path: string, method: string, msg: string) {
    setBusy(true);
    try {
      await api(path, { method });
      await invalidate();
      toast.success(msg);
      setConfirm(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const actions = (n: NotificationItem) => (
    <Dropdown items={[
      { label: "Preview email", icon: <Eye className="size-4" />, onSelect: () => setPreview(n.id) },
      n.status === "SCHEDULED" && { label: n.type === "CUSTOM" ? "Edit or reschedule" : "Reschedule", icon: <CalendarClock className="size-4" />, onSelect: () => setEdit(n) },
      n.status === "SCHEDULED" && { label: "Cancel", icon: <Ban className="size-4" />, danger: true, onSelect: () => setConfirm({ kind: "cancel", n }) },
      n.status === "FAILED" && n.type !== "ACCOUNT_INVITE" && n.type !== "PASSWORD_RESET" && { label: "Retry now", icon: <RefreshCw className="size-4" />, onSelect: () => act(`/notifications/${n.id}/retry`, "POST", "Queued for another attempt.") },
      !["SCHEDULED", "SENDING"].includes(n.status) && { label: "Delete from history", icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setConfirm({ kind: "delete", n }) },
    ]} />
  );

  return (
    <>
      <PageHeader eyebrow="Email" title="Notifications" description="Emails to instructors: what is scheduled, what was sent and anything that failed." actions={<Button variant="primary" icon={<MailPlus className="size-4" />} onClick={() => setCreating(true)}>New message</Button>} />
      {email.data?.mode === "dev" ? (
        <div className="mb-5"><Notice tone="warn" title="Development mode — emails are not being delivered">Nothing is actually sent. Each email is written to the server log and shown here as <b>Logged (dev mode)</b>. <Link to="/settings?tab=email" className="font-medium underline underline-offset-2">Configure SMTP</Link> to send for real.</Notice></div>
      ) : email.data?.mode === "smtp" ? (
        <p className="mb-5 flex items-center gap-2 text-[13px] text-fg-muted"><span className="size-2 rounded-full bg-emerald-500" /> Sending through <b className="font-medium text-fg">{email.data.host}</b> as {email.data.from}</p>
      ) : null}
      <div className="-mx-4 mb-6 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-5">
        {DELIVERY.map((d) => {
          const active = f.values.status === d.s;
          return (
            <button key={d.s} onClick={() => f.set({ view: d.s === "SCHEDULED" ? null : "history", status: active ? null : d.s })} aria-pressed={active}
              className={`card card-hover min-w-[136px] shrink-0 p-3.5 text-left sm:min-w-0 ${active ? "border-brand-500 ring-1 ring-brand-500" : ""}`}>
              <span className="flex items-center gap-2 text-[12.5px] font-medium text-fg-muted"><span className={`size-2 rounded-full ${d.dot}`} />{d.label}</span>
              <span className={`mt-1.5 block text-xl font-semibold tabular-nums ${d.s === "FAILED" && counts?.FAILED ? "text-red-600" : "text-fg"}`}>{counts ? counts[d.s] + (d.s === "SCHEDULED" ? counts.SENDING : 0) : "–"}</span>
            </button>
          );
        })}
      </div>
      <Tabs value={view} onChange={(v) => f.set({ view: v === "scheduled" ? null : v, status: null })} tabs={[
        { value: "scheduled" as const, label: "Scheduled", count: scheduledCount },
        { value: "history" as const, label: "History", count: historyCount },
        { value: "all" as const, label: "All" },
      ]} />
      <div className="mb-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,13rem))_auto]">
        <select className="input" aria-label="Status" value={f.values.status} onChange={(e) => f.set({ status: e.target.value })}>
          <option value="">Any status</option>
          {statusOptions.map((s) => <option key={s} value={s}>{NOTIFICATION_STATUS_LABELS[s]}{counts ? ` (${counts[s]})` : ""}</option>)}
        </select>
        <select className="input" aria-label="Type" value={f.values.type} onChange={(e) => f.set({ type: e.target.value })}>
          <option value="">Any type</option>
          {NOTIFICATION_TYPES.map((t) => <option key={t} value={t}>{NOTIFICATION_TYPE_LABELS[t]}</option>)}
        </select>
        <select className="input" aria-label="Instructor" value={f.values.instructorId} onChange={(e) => f.set({ instructorId: e.target.value })}>
          <option value="">All instructors</option>
          {inst.data?.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}
        </select>
        {filtered ? <Button variant="ghost" onClick={() => f.clear(["view"])}>Clear</Button> : <span className="hidden lg:block" />}
      </div>
      {q.isLoading ? <SkeletonRows /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.items.length ? (
        <div className="card">{filtered ? <EmptyState icon={<SearchX className="size-5" />} title="Nothing matches these filters" /> : view === "scheduled" ? <EmptyState icon={<BellRing className="size-5" />} title="Nothing scheduled">Reminders are planned automatically when you schedule a lesson with an instructor and a topic deadline.</EmptyState> : <EmptyState icon={<BellRing className="size-5" />} title="No emails yet" />}</div>
      ) : (
        <>
          <DataTable rows={q.data!.items} rowKey={(n) => n.id} onRowClick={(n) => setPreview(n.id)}
            columns={[
              { header: "Email", cell: (n) => <><p className="truncate font-medium">{NOTIFICATION_TYPE_LABELS[n.type]}</p><p className="truncate text-[12.5px] text-fg-muted">{n.type === "CUSTOM" && n.subject ? n.subject : n.lesson ? n.lesson.title : "—"}</p></> },
              { header: "Recipient", width: "22%", cell: (n) => <><p className="truncate">{n.recipientName}</p><p className="truncate text-[12.5px] text-fg-muted">{n.recipientEmail}</p></> },
              { header: view === "history" ? "Sent / due" : "Send time", width: "170px", cell: (n) => <When n={n} /> },
              { header: "Status", width: "170px", cell: (n) => <><NotificationBadge s={n.status} />{n.status === "FAILED" && n.lastError && <p className="mt-1 line-clamp-2 text-[12px] text-red-600" title={n.lastError}>{n.lastError}</p>}{n.status === "CANCELLED" && n.cancelReason && <p className="mt-1 line-clamp-2 text-[12px] text-fg-muted" title={n.cancelReason}>{n.cancelReason}</p>}</> },
              { header: "", width: "56px", cell: (n) => <div onClick={(e) => e.stopPropagation()}>{actions(n)}</div> },
            ]}
            mobile={(n) => (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2"><NotificationBadge s={n.status} /><span className="text-[12.5px] text-fg-muted">{fmt.dateTime(n.sentAt ?? n.scheduledFor)}</span></div>
                  <button className="text-left font-medium" onClick={() => setPreview(n.id)}>{NOTIFICATION_TYPE_LABELS[n.type]}</button>
                  <p className="truncate text-[13px] text-fg-muted">{n.recipientName}{n.lesson ? ` · ${n.lesson.title}` : ""}</p>
                  {n.status === "FAILED" && n.lastError && <p className="mt-1 text-[12px] text-red-600">{n.lastError}</p>}
                </div>
                {actions(n)}
              </div>
            )}
          />
          <Pagination page={q.data!.page} pageCount={q.data!.pageCount} total={q.data!.total} onPage={(p) => f.set({ page: p })} />
        </>
      )}

      <PreviewModal id={preview} onClose={() => setPreview(null)} />
      {edit && <EditModal n={edit} onClose={() => setEdit(null)} />}
      {creating && <CreateModal onClose={() => setCreating(false)} />}
      <ConfirmDialog open={confirm?.kind === "cancel"} title="Cancel this email?" confirmLabel="Cancel email" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => act(`/notifications/${confirm!.n.id}/cancel`, "POST", "Email cancelled.")}>
        <p>{confirm && <>The <b className="text-fg">{NOTIFICATION_TYPE_LABELS[confirm.n.type].toLowerCase()}</b> to {confirm.n.recipientName} won’t be sent. It stays in history as cancelled, and the system won’t schedule it again.</>}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm?.kind === "delete"} title="Delete from history?" confirmLabel="Delete" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => act(`/notifications/${confirm!.n.id}`, "DELETE", "Removed from history.")}>
        <p>This record is permanently removed from the notification history. It doesn’t affect any email that was already delivered.</p>
      </ConfirmDialog>
    </>
  );
}

function When({ n }: { n: NotificationItem }) {
  const fmt = useFormat();
  const at = n.sentAt ?? n.scheduledFor;
  return <><p className="tabular-nums text-[13.5px]">{fmt.dateTime(at)}</p><p className="text-[12px] text-fg-muted">{n.status === "SCHEDULED" ? relative(n.scheduledFor) : n.attempts > 1 ? `${n.attempts} attempts` : ""}</p></>;
}

function PreviewModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useNotification(id);
  const fmt = useFormat();
  const n = q.data;
  return (
    <Modal open={Boolean(id)} onClose={onClose} title="Email preview" wide footer={<Button onClick={onClose}>Close</Button>}>
      {q.isLoading ? <div className="flex justify-center py-10"><Spinner /></div> : q.isError || !n ? <ErrorState error={q.error} /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2"><NotificationBadge s={n.status} /><span className="text-[13px] text-fg-muted">{NOTIFICATION_TYPE_LABELS[n.type]}</span></div>
          {n.status === "FAILED" && n.lastError && <Notice tone="danger" title="Delivery failed">{n.lastError}</Notice>}
          {n.status === "LOGGED" && <Notice tone="warn">Development mode: this email was written to the server log. It was <b>not</b> delivered to the recipient.</Notice>}
          {n.status === "CANCELLED" && n.cancelReason && <Notice icon={null}>{n.cancelReason}</Notice>}
          <div className="overflow-hidden rounded-lg border border-line">
            <dl className="grid gap-x-4 gap-y-1.5 border-b border-line bg-hover px-4 py-3 text-[13px] sm:grid-cols-[80px_1fr]">
              <dt className="text-fg-muted">To</dt><dd className="break-all text-fg">{n.preview.to}</dd>
              <dt className="text-fg-muted">From</dt><dd className="break-all text-fg">{n.preview.from}</dd>
              {n.preview.replyTo && <><dt className="text-fg-muted">Reply-to</dt><dd className="break-all text-fg">{n.preview.replyTo}</dd></>}
              <dt className="text-fg-muted">{n.sentAt ? "Sent" : "Scheduled"}</dt><dd className="text-fg">{fmt.dateTime(n.sentAt ?? n.scheduledFor)}</dd>
              {n.lesson && <><dt className="text-fg-muted">Lesson</dt><dd><Link className="link" to={`/lessons/${n.lesson.id}`} onClick={onClose}>{n.lesson.title}</Link></dd></>}
            </dl>
            <div className="px-4 py-4">
              <p className="section-title mb-1">Subject</p><p className="mb-3 text-[15px] font-semibold text-fg">{n.preview.subject}</p>
              <pre className="max-h-[42vh] overflow-auto font-sans text-[13.5px] leading-relaxed whitespace-pre-wrap text-fg">{n.preview.text}</pre>
            </div>
          </div>
          {n.status === "SCHEDULED" && <p className="text-[12.5px] text-fg-muted">Content is generated when the email is sent, so it always reflects the latest lesson details.</p>}
        </div>
      )}
    </Modal>
  );
}

function EditModal({ n, onClose }: { n: NotificationItem; onClose: () => void }) {
  const config = useConfig();
  const toast = useToast();
  const invalidate = useInvalidate();
  const custom = n.type === "CUSTOM";
  const f = useForm({ scheduledFor: utcToZonedLocal(n.scheduledFor, config.timeZone), subject: n.subject ?? "", message: n.customMessage ?? "" });
  async function save() {
    const body = custom ? f.values : { scheduledFor: f.values.scheduledFor };
    const r = await f.submit(notificationUpdateSchema, body, () => api(`/notifications/${n.id}`, { method: "PATCH", body }));
    if (r) {
      await invalidate();
      toast.success("Email updated.");
      onClose();
    }
  }
  return (
    <Modal open onClose={onClose} busy={f.busy} title={custom ? "Edit message" : "Reschedule email"} footer={<><Button onClick={onClose} disabled={f.busy}>Cancel</Button><Button variant="primary" loading={f.busy} onClick={save}>Save</Button></>}>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        <p className="text-[13px] text-fg-muted">{NOTIFICATION_TYPE_LABELS[n.type]} to <b className="text-fg">{n.recipientName}</b>{n.lesson ? <> for “{n.lesson.title}”</> : null}.</p>
        <Field id="scheduledFor" label={`Send time (${config.timeZone})`} error={f.errors.scheduledFor} hint={!custom ? "Rescheduled reminders keep this time even if the lesson deadline changes later." : undefined}>
          <input id="scheduledFor" type="datetime-local" className={f.cls("scheduledFor")} value={f.values.scheduledFor} onChange={(e) => f.set("scheduledFor", e.target.value)} {...f.props("scheduledFor")} />
        </Field>
        {custom && <MessageFields f={f} />}
      </form>
    </Modal>
  );
}

interface MsgForm {
  values: { subject: string; message: string };
  errors: Record<string, string>;
  set: (key: "subject" | "message", value: string) => void;
  cls: (key: string, extra?: string) => string;
  props: (key: string) => Record<string, unknown>;
}
function MessageFields({ f }: { f: MsgForm }) {
  return (
    <>
      <Field id="subject" label="Subject" required error={f.errors.subject}>
        <input id="subject" className={f.cls("subject")} maxLength={200} value={f.values.subject} onChange={(e) => f.set("subject", e.target.value)} {...f.props("subject")} />
      </Field>
      <Field id="message" label="Message" required error={f.errors.message}>
        <textarea id="message" rows={6} maxLength={5000} className={f.cls("message", "[field-sizing:content] min-h-36")} value={f.values.message} onChange={(e) => f.set("message", e.target.value)} {...f.props("message")} />
      </Field>
    </>
  );
}

function CreateModal({ onClose }: { onClose: () => void }) {
  const config = useConfig();
  const toast = useToast();
  const invalidate = useInvalidate();
  const inst = useInstructorOptions();
  const lessons = useLessonOptions();
  const fmt = useFormat();
  const soon = utcToZonedLocal(new Date(Date.now() + 10 * 60_000), config.timeZone);
  const f = useForm({ instructorId: "", lessonId: "", scheduledFor: soon, subject: "", message: "" });
  async function save() {
    const body = { ...f.values, lessonId: f.values.lessonId || null };
    const r = await f.submit(notificationCreateSchema, body, () => api("/notifications", { body }));
    if (r) {
      await invalidate();
      toast.success("Message scheduled.");
      onClose();
    }
  }
  const active = inst.data?.filter((i) => i.status === "ACTIVE") ?? [];
  return (
    <Modal open onClose={onClose} busy={f.busy} wide title="New message to an instructor" footer={<><Button onClick={onClose} disabled={f.busy}>Cancel</Button><Button variant="primary" loading={f.busy} onClick={save}>Schedule message</Button></>}>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="instructorId" label="Instructor" required error={f.errors.instructorId}>
            <select id="instructorId" className={f.cls("instructorId")} value={f.values.instructorId} onChange={(e) => f.set("instructorId", e.target.value)} {...f.props("instructorId")}>
              <option value="">Select…</option>
              {active.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}
            </select>
          </Field>
          <Field id="lessonId" label="About a lesson (optional)" error={f.errors.lessonId}>
            <select id="lessonId" className={f.cls("lessonId")} value={f.values.lessonId} onChange={(e) => f.set("lessonId", e.target.value)} {...f.props("lessonId")}>
              <option value="">None</option>
              {lessons.data?.map((l) => <option key={l.id} value={l.id}>{l.title} ({fmt.date(l.startsAt)})</option>)}
            </select>
          </Field>
        </div>
        <Field id="scheduledFor" label={`Send time (${config.timeZone})`} required error={f.errors.scheduledFor} hint="Set a time a few minutes from now to send it almost immediately.">
          <input id="scheduledFor" type="datetime-local" className={f.cls("scheduledFor")} value={f.values.scheduledFor} onChange={(e) => f.set("scheduledFor", e.target.value)} {...f.props("scheduledFor")} />
        </Field>
        <MessageFields f={f} />
      </form>
    </Modal>
  );
}

