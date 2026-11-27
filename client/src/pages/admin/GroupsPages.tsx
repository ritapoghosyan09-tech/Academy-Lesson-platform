import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CalendarPlus, Layers, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { groupInputSchema } from "@shared/schemas";
import type { GroupDetail, GroupSummary } from "@shared/types";
import { api } from "@/api/client";
import { useGroup, useGroups, useInstructorOptions, useInvalidate } from "@/api/hooks";
import { useFormat } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, DataTable, LessonBadge, PageHeader, SubmissionBadge } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonPage, SkeletonRows, useToast } from "@/components/ui/feedback";
import { Field, FormError, useForm } from "@/components/ui/form";
import { ConfirmDialog, Dropdown, Modal } from "@/components/ui/overlay";
import { InstructorSelect } from "@/components/forms/InstructorSelect";

// ---------- list ----------
export function GroupsPage() {
  const q = useGroups();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader eyebrow="Manage" title="Groups" description="Cohorts of lessons. Open a group to assign an instructor to each lesson."
        actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>New group</Button>} />
      {q.isLoading ? <SkeletonRows rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? (
        <div className="card"><EmptyState icon={<Layers />} title="No groups yet" action={<Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>New group</Button>}>Create a group, then add its lessons and assign instructors.</EmptyState></div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data!.map((g) => <GroupCard key={g.id} g={g} />)}
        </div>
      )}
      {creating && <GroupModal onClose={() => setCreating(false)} />}
    </>
  );
}

function GroupCard({ g }: { g: GroupSummary }) {
  const pct = g.lessonCount ? Math.round((g.assignedCount / g.lessonCount) * 100) : 0;
  return (
    <Link to={`/groups/${g.id}`} className="card card-hover flex flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Layers className="size-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-fg">{g.name}</p>
          <p className="truncate text-[13px] text-fg-muted">{g.description || `${g.lessonCount} lesson${g.lessonCount === 1 ? "" : "s"}`}</p>
        </div>
      </div>
      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
          <span className="text-fg-muted">Instructors assigned</span>
          <span className="font-medium text-fg tabular-nums">{g.assignedCount} / {g.lessonCount}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuemin={0} aria-valuemax={g.lessonCount} aria-valuenow={g.assignedCount} aria-label={`${g.assignedCount} of ${g.lessonCount} lessons have an instructor`}>
          <div className={`h-full rounded-full ${pct === 100 ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </Link>
  );
}

function GroupModal({ group, onClose }: { group?: GroupDetail; onClose: () => void }) {
  const f = useForm({ name: group?.name ?? "", description: group?.description ?? "" });
  const toast = useToast();
  const invalidate = useInvalidate();
  const navigate = useNavigate();
  async function save() {
    const r = await f.submit(groupInputSchema, f.values, () => (group ? api<GroupDetail>(`/groups/${group.id}`, { method: "PATCH", body: f.values }) : api<GroupDetail>("/groups", { body: f.values })));
    if (r) {
      await invalidate();
      toast.success(group ? "Group saved." : `Group “${r.name}” created.`);
      onClose();
      if (!group) navigate(`/groups/${r.id}`);
    }
  }
  return (
    <Modal open onClose={onClose} busy={f.busy} title={group ? "Edit group" : "New group"} footer={<><Button onClick={onClose} disabled={f.busy}>Cancel</Button><Button variant="primary" loading={f.busy} onClick={save}>{group ? "Save" : "Create group"}</Button></>}>
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormError message={f.formError} />
        <Field id="name" label="Group name" required error={f.errors.name}>
          <input id="name" className={f.cls("name")} maxLength={120} value={f.values.name} placeholder="e.g. Academy 2.5" onChange={(e) => f.set("name", e.target.value)} {...f.props("name")} />
        </Field>
        <Field id="description" label="Description" error={f.errors.description} hint="Optional.">
          <textarea id="description" rows={3} className={f.cls("description")} maxLength={2000} value={f.values.description} onChange={(e) => f.set("description", e.target.value)} {...f.props("description")} />
        </Field>
      </form>
    </Modal>
  );
}

// ---------- detail ----------
export function GroupDetailPage() {
  const { id = "" } = useParams();
  const q = useGroup(id);
  const inst = useInstructorOptions();
  const fmt = useFormat();
  const toast = useToast();
  const invalidate = useInvalidate();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} title="Group not available" />;
  const g = q.data;
  const activeInstructors = inst.data?.filter((i) => i.status === "ACTIVE").length ?? 0;
  const scheduled = g.lessons.filter((l) => l.status === "SCHEDULED").length;

  return (
    <>
      <PageHeader back={{ to: "/groups", label: "Groups" }} eyebrow="Group" title={g.name} description={g.description || `${g.lessonCount} lesson${g.lessonCount === 1 ? "" : "s"}`}
        actions={<>
          <ButtonLink to={`/lessons/new?groupId=${g.id}`} icon={<CalendarPlus />}>Add lesson</ButtonLink>
          <Dropdown label="Group actions" items={[
            { label: "Edit group", icon: <Pencil />, onSelect: () => setEditing(true) },
            { label: "Delete group", icon: <Trash2 />, danger: true, onSelect: () => setDel(true) },
          ]} />
        </>} />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Lessons" value={g.lessonCount} />
        <Stat label="Instructor assigned" value={g.assignedCount} />
        <Stat label="Unassigned" value={g.lessonCount - g.assignedCount} tone={g.lessonCount - g.assignedCount ? "text-amber-700" : undefined} />
        <Stat label="Scheduled" value={scheduled} />
      </div>

      {inst.isSuccess && activeInstructors === 0 && (
        <div className="mb-5"><Notice title="No instructors yet">Add your instructors first; they’ll then appear in the instructor dropdown for every lesson. <Link to="/instructors/new" className="font-medium underline underline-offset-2">Add instructor</Link></Notice></div>
      )}

      {g.lessons.length === 0 ? (
        <div className="card"><EmptyState icon={<CalendarPlus />} title="No lessons in this group" action={<ButtonLink to={`/lessons/new?groupId=${g.id}`} variant="primary" icon={<CalendarPlus />}>Add lesson</ButtonLink>}>Add the group’s lessons, then assign an instructor to each one.</EmptyState></div>
      ) : (
        <>
          <DataTable rows={g.lessons} rowKey={(l) => l.id}
            columns={[
              { header: "Lesson", cell: (l) => <><Link to={`/lessons/${l.id}`} className="block truncate font-medium hover:text-brand-600">{l.title}</Link><p className="truncate text-[12.5px] text-fg-muted">{fmt.lessonDate(l.startsAt)}</p></> },
              { header: "Status", width: "220px", cell: (l) => <div className="flex flex-wrap gap-1.5"><LessonBadge s={l.status} />{l.submission && <SubmissionBadge s={l.submission.status} />}</div> },
              { header: "Instructor", width: "280px", cell: (l) => <InstructorSelect lesson={l} /> },
            ]}
            mobile={(l) => (
              <div>
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div className="min-w-0"><Link to={`/lessons/${l.id}`} className="block truncate font-medium">{l.title}</Link><p className="text-[12.5px] text-fg-muted">{fmt.lessonDate(l.startsAt)}</p></div>
                  <LessonBadge s={l.status} />
                </div>
                <label className="mb-1 block text-[12px] font-medium text-fg-muted">Instructor</label>
                <InstructorSelect lesson={l} />
              </div>
            )}
          />
          <p className="mt-3 flex items-start gap-2 text-[12.5px] text-fg-muted"><Users className="mt-0.5 size-3.5 shrink-0" /><span>Assignments save immediately. Instructors are emailed only once a lesson is scheduled with a date and topic deadline; assigning a draft lesson sends nothing.</span></p>
          {activeInstructors > 0 && <p className="mt-1.5 flex items-start gap-2 text-[12.5px] text-fg-muted"><UserPlus className="mt-0.5 size-3.5 shrink-0" /><span>Missing someone? <Link to="/instructors/new" className="link">Add an instructor</Link>.</span></p>}
        </>
      )}

      {editing && <GroupModal group={g} onClose={() => setEditing(false)} />}
      <ConfirmDialog open={del} title={`Delete “${g.name}”?`} confirmLabel="Delete group" busy={busy} onCancel={() => setDel(false)} onConfirm={async () => {
        setBusy(true);
        try {
          await api(`/groups/${g.id}`, { method: "DELETE" });
          await invalidate();
          toast.success(`Deleted group “${g.name}”.`);
          navigate("/groups", { replace: true });
        } catch (e) {
          toast.error((e as Error).message);
          setBusy(false);
        }
      }}>
        <p>The group is removed. Its {g.lessonCount} lesson{g.lessonCount === 1 ? "" : "s"} and their instructor assignments are kept; they just won’t belong to a group any more.</p>
      </ConfirmDialog>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return <Card className="!p-4"><p className="text-[13px] font-medium text-fg-muted">{label}</p><p className={`mt-1.5 text-xl font-semibold tabular-nums ${tone ?? "text-fg"}`}>{value}</p></Card>;
}
