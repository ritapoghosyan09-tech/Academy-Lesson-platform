import { useEffect, useState } from "react";
import clsx from "clsx";
import type { LessonDetail, LessonSummary } from "@shared/types";
import { api } from "@/api/client";
import { useInstructorOptions, useInvalidate } from "@/api/hooks";
import { Spinner, useToast } from "@/components/ui/feedback";

/**
 * Inline instructor assignment for one lesson. Saves immediately through PUT /lessons/:id/instructor;
 * on failure the previous choice is restored and the server's message is shown.
 */
export function InstructorSelect({ lesson, className }: { lesson: LessonSummary; className?: string }) {
  const inst = useInstructorOptions();
  const invalidate = useInvalidate();
  const toast = useToast();
  const current = lesson.instructor?.id ?? "";
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(current), [current]);
  // Inactive instructors can't be newly assigned, but a current inactive assignee stays visible.
  const options = (inst.data ?? []).filter((i) => i.status === "ACTIVE" || i.id === current);

  async function change(next: string) {
    const prev = value;
    setValue(next);
    setBusy(true);
    try {
      const r = await api<LessonDetail>(`/lessons/${lesson.id}/instructor`, { method: "PUT", body: { instructorId: next || null } });
      await invalidate();
      toast.success(r.instructor ? `${r.instructor.fullName} assigned to ${r.title}.` : `${r.title} is now unassigned.`);
    } catch (e) {
      setValue(prev);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={clsx("relative", className)}>
      <select aria-label={`Instructor for ${lesson.title}`} className={clsx("input pr-14", !value && "text-fg-muted")} value={value} disabled={busy || inst.isLoading} onChange={(e) => change(e.target.value)}>
        <option value="">Unassigned</option>
        {options.map((i) => <option key={i.id} value={i.id}>{i.fullName}{i.status !== "ACTIVE" ? " (inactive)" : ""}</option>)}
      </select>
      {busy && <Spinner className="absolute top-1/2 right-8 -translate-y-1/2 text-brand-500" />}
    </div>
  );
}
