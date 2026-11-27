import { ArrowDown, ArrowUp, CornerDownRight, FileText, Link2, ListTree, Plus, StickyNote, Trash2 } from "lucide-react";
import clsx from "clsx";
import type { SubmissionContentView } from "@shared/types";
import { IconButton } from "../ui/button";

export type Sub = { key: string; title: string; details: string };
export type Topic = { key: string; title: string; details: string; subtopics: Sub[] };
export type LinkRow = { key: string; label: string; url: string };
export type TopicDraft = { title: string; description: string; notes: string; topics: Topic[]; links: LinkRow[] };

let seq = 0;
const k = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

export function toDraft(c?: Partial<SubmissionContentView> | null): TopicDraft {
  return {
    title: c?.title ?? "",
    description: c?.description ?? "",
    notes: c?.notes ?? "",
    topics: (c?.topics ?? []).map((t) => ({ key: k(), title: t.title, details: t.details ?? "", subtopics: t.subtopics.map((s) => ({ key: k(), title: s.title, details: s.details ?? "" })) })),
    links: (c?.links ?? []).map((l) => ({ key: k(), label: l.label ?? "", url: l.url })),
  };
}

export function fromDraft(d: TopicDraft) {
  return {
    title: d.title,
    description: d.description,
    notes: d.notes,
    topics: d.topics.map((t) => ({ title: t.title, details: t.details, subtopics: t.subtopics.map((s) => ({ title: s.title, details: s.details })) })),
    links: d.links.map((l) => ({ label: l.label, url: l.url })),
  };
}

function move<T>(arr: T[], from: number, to: number) {
  if (to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

export function TopicEditor({ value, onChange, errors, onClearError, disabled }: { value: TopicDraft; onChange: (fn: (d: TopicDraft) => TopicDraft) => void; errors: Record<string, string>; onClearError: (key: string) => void; disabled?: boolean }) {
  const v = value;
  const cls = (key: string, extra?: string) => clsx("input", errors[key] && "input-error", extra);
  const p = (key: string) => ({ "data-field": key, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${key}-error` : undefined, disabled });
  const E = ({ id }: { id: string }) => (errors[id] ? <p id={`${id}-error`} className="field-error">{errors[id]}</p> : null);
  const setTopics = (fn: (t: Topic[]) => Topic[]) => onChange((d) => ({ ...d, topics: fn(d.topics) }));
  const setLinks = (fn: (l: LinkRow[]) => LinkRow[]) => onChange((d) => ({ ...d, links: fn(d.links) }));

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="card p-4 sm:p-6">
        <Head icon={<FileText className="size-4" />} title="Proposed topic" hint="The main topic and what the lesson will cover." />
        <div className="space-y-5">
          <div>
            <label htmlFor="topic-title" className="label">Topic title <span className="text-red-500" aria-hidden>*</span></label>
            <input id="topic-title" className={cls("title", "font-medium")} maxLength={200} value={v.title} placeholder="e.g. Building REST APIs with Express.js"
              onChange={(e) => { const x = e.target.value; onChange((d) => ({ ...d, title: x })); onClearError("title"); }} {...p("title")} />
            <E id="title" />
          </div>
          <div>
            <label htmlFor="topic-description" className="label">Topic description <span className="text-red-500" aria-hidden>*</span></label>
            <textarea id="topic-description" rows={5} className={cls("description", "[field-sizing:content] min-h-32 leading-relaxed")} maxLength={10000} value={v.description} placeholder="What students will learn, the approach, prerequisites…"
              onChange={(e) => { const x = e.target.value; onChange((d) => ({ ...d, description: x })); onClearError("description"); }} {...p("description")} />
            <E id="description" />
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-6">
        <Head icon={<ListTree className="size-4" />} title="Topic outline" hint="Optional: break the lesson into topics and subtopics. Reorder with the arrows." />
        {v.topics.length > 0 && (
          <ol className="mb-4 space-y-4">
            {v.topics.map((t, ti) => (
              <li key={t.key} className="rounded-lg border border-line bg-hover p-3.5 sm:p-4">
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-50 text-[12.5px] font-semibold text-brand-700 tabular-nums">{String(ti + 1).padStart(2, "0")}</span>
                  <span className="text-[13px] font-medium text-fg-muted">Topic {ti + 1}</span>
                  {!disabled && (
                    <div className="ml-auto flex items-center gap-0.5">
                      <IconButton label={`Move topic ${ti + 1} up`} disabled={ti === 0} onClick={() => setTopics((x) => move(x, ti, ti - 1))}><ArrowUp className="size-4" /></IconButton>
                      <IconButton label={`Move topic ${ti + 1} down`} disabled={ti === v.topics.length - 1} onClick={() => setTopics((x) => move(x, ti, ti + 1))}><ArrowDown className="size-4" /></IconButton>
                      <IconButton label={`Remove topic ${ti + 1}`} danger onClick={() => setTopics((x) => x.filter((_, i) => i !== ti))}><Trash2 className="size-4" /></IconButton>
                    </div>
                  )}
                </div>
                <input className={cls(`topics.${ti}.title`, "font-medium")} maxLength={200} value={t.title} placeholder="Topic title" aria-label={`Topic ${ti + 1} title`}
                  onChange={(e) => { const x = e.target.value; setTopics((ts) => ts.map((y, i) => (i === ti ? { ...y, title: x } : y))); onClearError(`topics.${ti}.title`); }} {...p(`topics.${ti}.title`)} />
                <E id={`topics.${ti}.title`} />
                <textarea rows={2} className={cls(`topics.${ti}.details`, "mt-2 [field-sizing:content] min-h-16 text-[14px] leading-relaxed")} maxLength={5000} value={t.details} placeholder="Details (optional)" aria-label={`Topic ${ti + 1} details`}
                  onChange={(e) => { const x = e.target.value; setTopics((ts) => ts.map((y, i) => (i === ti ? { ...y, details: x } : y))); }} {...p(`topics.${ti}.details`)} />
                {t.subtopics.length > 0 && (
                  <ol className="mt-3 space-y-2.5 border-l-2 border-line pl-3 sm:ml-3 sm:pl-4">
                    {t.subtopics.map((s, si) => {
                      const base = `topics.${ti}.subtopics.${si}`;
                      const setSubs = (fn: (s: Sub[]) => Sub[]) => setTopics((ts) => ts.map((y, i) => (i === ti ? { ...y, subtopics: fn(y.subtopics) } : y)));
                      return (
                        <li key={s.key} className="rounded-lg border border-line bg-surface p-3">
                          <div className="mb-2 flex items-center gap-2">
                            <CornerDownRight className="size-3.5 text-fg-faint" />
                            <span className="text-[12.5px] font-semibold text-fg-muted tabular-nums">{ti + 1}.{si + 1}</span>
                            {!disabled && (
                              <div className="ml-auto flex items-center gap-0.5">
                                <IconButton className="size-7" label={`Move subtopic ${ti + 1}.${si + 1} up`} disabled={si === 0} onClick={() => setSubs((x) => move(x, si, si - 1))}><ArrowUp className="size-3.5" /></IconButton>
                                <IconButton className="size-7" label={`Move subtopic ${ti + 1}.${si + 1} down`} disabled={si === t.subtopics.length - 1} onClick={() => setSubs((x) => move(x, si, si + 1))}><ArrowDown className="size-3.5" /></IconButton>
                                <IconButton className="size-7" label={`Remove subtopic ${ti + 1}.${si + 1}`} danger onClick={() => setSubs((x) => x.filter((_, j) => j !== si))}><Trash2 className="size-3.5" /></IconButton>
                              </div>
                            )}
                          </div>
                          <input className={cls(`${base}.title`, "py-2 text-[14px]")} maxLength={200} value={s.title} placeholder="Subtopic title" aria-label={`Subtopic ${ti + 1}.${si + 1} title`}
                            onChange={(e) => { const x = e.target.value; setSubs((ss) => ss.map((y, j) => (j === si ? { ...y, title: x } : y))); onClearError(`${base}.title`); }} {...p(`${base}.title`)} />
                          <E id={`${base}.title`} />
                          <textarea rows={1} className={cls(`${base}.details`, "mt-2 [field-sizing:content] min-h-12 py-2 text-[13.5px]")} maxLength={3000} value={s.details} placeholder="Details (optional)" aria-label={`Subtopic ${ti + 1}.${si + 1} details`}
                            onChange={(e) => { const x = e.target.value; setSubs((ss) => ss.map((y, j) => (j === si ? { ...y, details: x } : y))); }} {...p(`${base}.details`)} />
                        </li>
                      );
                    })}
                  </ol>
                )}
                {!disabled && (
                  <button type="button" className="btn btn-ghost btn-sm mt-2.5 -ml-1 text-brand-600 hover:bg-brand-50 hover:text-brand-700" disabled={t.subtopics.length >= 30}
                    onClick={() => setTopics((ts) => ts.map((y, i) => (i === ti ? { ...y, subtopics: [...y.subtopics, { key: k(), title: "", details: "" }] } : y)))}>
                    <Plus className="size-3.5" /> Add subtopic
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
        {errors.topics && <p className="field-error mb-3">{errors.topics}</p>}
        {!disabled && <button type="button" className="btn btn-secondary border-dashed" disabled={v.topics.length >= 50} onClick={() => setTopics((t) => [...t, { key: k(), title: "", details: "", subtopics: [] }])}><Plus className="size-4" /> Add topic</button>}
        {disabled && v.topics.length === 0 && <p className="text-sm text-fg-muted">No outline.</p>}
      </section>

      <section className="card p-4 sm:p-6">
        <Head icon={<Link2 className="size-4" />} title="Reference links" hint="Optional: articles, docs or videos for this lesson." />
        {v.links.length > 0 && (
          <ol className="mb-4 space-y-3">
            {v.links.map((l, li) => (
              <li key={l.key} className="flex flex-col gap-2 rounded-lg border border-line bg-hover p-3 sm:flex-row sm:items-start">
                <div className="sm:w-52">
                  <input className={cls(`links.${li}.label`, "py-2 text-[14px]")} maxLength={200} value={l.label} placeholder="Label (optional)" aria-label={`Link ${li + 1} label`}
                    onChange={(e) => { const x = e.target.value; setLinks((ls) => ls.map((y, i) => (i === li ? { ...y, label: x } : y))); }} {...p(`links.${li}.label`)} />
                </div>
                <div className="min-w-0 flex-1">
                  <input type="url" inputMode="url" className={cls(`links.${li}.url`, "py-2 text-[14px]")} maxLength={2000} value={l.url} placeholder="https://…" aria-label={`Link ${li + 1} URL`}
                    onChange={(e) => { const x = e.target.value; setLinks((ls) => ls.map((y, i) => (i === li ? { ...y, url: x } : y))); onClearError(`links.${li}.url`); }} {...p(`links.${li}.url`)} />
                  <E id={`links.${li}.url`} />
                </div>
                {!disabled && (
                  <div className="flex items-center gap-0.5 self-end sm:self-auto sm:pt-1">
                    <IconButton label={`Move link ${li + 1} up`} disabled={li === 0} onClick={() => setLinks((x) => move(x, li, li - 1))}><ArrowUp className="size-4" /></IconButton>
                    <IconButton label={`Move link ${li + 1} down`} disabled={li === v.links.length - 1} onClick={() => setLinks((x) => move(x, li, li + 1))}><ArrowDown className="size-4" /></IconButton>
                    <IconButton label={`Remove link ${li + 1}`} danger onClick={() => setLinks((x) => x.filter((_, i) => i !== li))}><Trash2 className="size-4" /></IconButton>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        {!disabled && <button type="button" className="btn btn-secondary btn-sm" disabled={v.links.length >= 30} onClick={() => setLinks((l) => [...l, { key: k(), label: "", url: "" }])}><Plus className="size-3.5" /> Add link</button>}
      </section>

      <section className="card p-4 sm:p-6">
        <Head icon={<StickyNote className="size-4" />} title="Additional notes" hint="Optional: anything else for the academy." />
        <textarea rows={3} className={cls("notes", "[field-sizing:content] min-h-24 leading-relaxed")} maxLength={5000} value={v.notes} placeholder="Optional" aria-label="Additional notes"
          onChange={(e) => { const x = e.target.value; onChange((d) => ({ ...d, notes: x })); }} {...p("notes")} />
        <E id="notes" />
      </section>
    </div>
  );
}

function Head({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted shadow-xs">{icon}</span>
      <div><h2 className="text-[15px] font-semibold text-fg">{title}</h2>{hint && <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>}</div>
    </div>
  );
}

/** Read-only rendering of submitted content (review page, history, portal). */
export function TopicContentView({ c }: { c: SubmissionContentView }) {
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-fg">{c.title || <span className="text-fg-faint">Untitled</span>}</h3>
        {c.description && <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-line text-fg-muted">{c.description}</p>}
      </div>
      {c.topics.length > 0 && (
        <ol className="space-y-3">
          {c.topics.map((t, i) => (
            <li key={i} className="flex gap-3 rounded-lg border border-line bg-hover p-3.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-50 text-[12px] font-semibold text-brand-700 tabular-nums">{i + 1}</span>
              <div className="min-w-0">
                <p className="font-medium text-fg">{t.title}</p>
                {t.details && <p className="mt-0.5 text-[13.5px] whitespace-pre-line text-fg-muted">{t.details}</p>}
                {t.subtopics.length > 0 && (
                  <ol className="mt-2 space-y-1.5 border-l-2 border-line pl-3">
                    {t.subtopics.map((s, j) => (
                      <li key={j}><p className="text-[13.5px] text-fg"><span className="mr-1.5 font-medium text-fg-faint tabular-nums">{i + 1}.{j + 1}</span>{s.title}</p>{s.details && <p className="text-[13px] whitespace-pre-line text-fg-muted">{s.details}</p>}</li>
                    ))}
                  </ol>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {c.links.length > 0 && (
        <div>
          <p className="section-title mb-2">Reference links</p>
          <ul className="space-y-1">
            {c.links.map((l, i) => (
              <li key={i} className="min-w-0"><a href={l.url} target="_blank" rel="noopener noreferrer" className="link block truncate text-[13.5px]">{l.label || l.url}</a></li>
            ))}
          </ul>
        </div>
      )}
      {c.notes && (
        <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 p-3.5">
          <p className="section-title mb-1 text-amber-800">Notes</p>
          <p className="text-[13.5px] whitespace-pre-line text-fg">{c.notes}</p>
        </div>
      )}
    </div>
  );
}
