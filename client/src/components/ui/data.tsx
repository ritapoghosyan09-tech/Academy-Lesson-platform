import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import {
  INSTRUCTOR_STATUS_LABELS, LESSON_STATUS_LABELS, NOTIFICATION_STATUS_LABELS, SUBMISSION_STATUS_LABELS,
  type InstructorStatus, type LessonStatus, type NotificationStatus, type SubmissionStatus,
} from "@shared/enums";
import { initials } from "@/lib/format";

const pill = "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] leading-[18px] font-medium whitespace-nowrap ring-1 ring-inset";
const tone = {
  slate: ["bg-gray-50 text-gray-700 ring-gray-200", "bg-gray-400"],
  blue: ["bg-brand-50 text-brand-700 ring-brand-100", "bg-brand-500"],
  violet: ["bg-violet-50 text-violet-700 ring-violet-200/70", "bg-violet-500"],
  green: ["bg-emerald-50 text-emerald-700 ring-emerald-200/70", "bg-emerald-500"],
  amber: ["bg-amber-50 text-amber-800 ring-amber-200/80", "bg-amber-500"],
  red: ["bg-red-50 text-red-700 ring-red-200/70", "bg-red-500"],
} as const;
export type Tone = keyof typeof tone;

export function Badge({ t = "slate", children, className, dot = true }: { t?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return <span className={clsx(pill, tone[t][0], className)}>{dot && <span className={clsx("size-1.5 shrink-0 rounded-full", tone[t][1])} />}{children}</span>;
}

const LESSON_TONE: Record<LessonStatus, Tone> = { DRAFT: "slate", SCHEDULED: "blue", COMPLETED: "green", CANCELLED: "red" };
const SUB_TONE: Record<SubmissionStatus, Tone> = { PENDING: "amber", SUBMITTED: "blue", APPROVED: "green", REVISION_REQUESTED: "violet", OVERDUE: "red" };
const NOTIF_TONE: Record<NotificationStatus, Tone> = { SCHEDULED: "blue", SENDING: "violet", SENT: "green", LOGGED: "amber", FAILED: "red", CANCELLED: "slate" };

export const LessonBadge = ({ s, className }: { s: LessonStatus; className?: string }) => <Badge t={LESSON_TONE[s]} className={className}>{LESSON_STATUS_LABELS[s]}</Badge>;
export const SubmissionBadge = ({ s, className }: { s: SubmissionStatus; className?: string }) => <Badge t={SUB_TONE[s]} className={className}>{SUBMISSION_STATUS_LABELS[s]}</Badge>;
export const NotificationBadge = ({ s }: { s: NotificationStatus }) => <Badge t={NOTIF_TONE[s]}>{NOTIFICATION_STATUS_LABELS[s]}</Badge>;
export const SUBMISSION_TONE = SUB_TONE;
/** Solid swatch colours for charts/legends, matched to the badge tones. */
export const SWATCH: Record<Tone, string> = { slate: "bg-gray-400", blue: "bg-brand-500", violet: "bg-violet-500", green: "bg-emerald-500", amber: "bg-amber-400", red: "bg-red-500" };
export const InstructorBadge = ({ s }: { s: InstructorStatus }) => <Badge t={s === "ACTIVE" ? "green" : "slate"}>{INSTRUCTOR_STATUS_LABELS[s]}</Badge>;

export function PageHeader({ eyebrow, title, description, actions, back }: { eyebrow?: string; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="mb-6 sm:mb-7">
      {back && <Link to={back.to} className="mb-3 inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-fg-muted hover:text-fg"><ChevronLeft className="size-4" /> {back.label}</Link>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
          <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.01em] break-words text-fg sm:text-2xl">{title}</h1>
          {description && <div className="mt-1.5 max-w-2xl text-sm text-fg-muted">{description}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({ title, icon, action, children, className, padded = true, description }: { title?: React.ReactNode; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean; description?: React.ReactNode }) {
  return (
    <section className={clsx("card min-w-0", padded && "p-5", className)}>
      {title && (
        <div className={clsx("flex items-start justify-between gap-3", padded ? "mb-4" : "border-b border-line px-5 py-3.5")}>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-fg">{icon && <span className="text-fg-muted [&>svg]:size-4">{icon}</span>}{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const ACCENT = {
  violet: "bg-violet-50 text-violet-600",
  blue: "bg-brand-50 text-brand-600",
  green: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
  slate: "bg-gray-100 text-gray-600",
} as const;

export function StatCard({ to, icon, label, value, note, accent = "blue", emphasis }: { to: string; icon: React.ReactNode; label: string; value: number | string; note?: string; accent?: keyof typeof ACCENT; emphasis?: boolean }) {
  return (
    <Link to={to} className={clsx("card card-hover group flex min-w-0 flex-col p-4", emphasis && "border-red-200")}>
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-medium text-fg-muted">{label}</p>
        <span className={clsx("flex size-7 shrink-0 items-center justify-center rounded-md [&>svg]:size-4", ACCENT[accent])}>{icon}</span>
      </div>
      <p className={clsx("mt-2 text-[26px] leading-none font-semibold tracking-tight tabular-nums", emphasis ? "text-red-600" : "text-fg")}>{value}</p>
      {note && <p className="mt-1.5 truncate text-[12px] text-fg-faint">{note}</p>}
    </Link>
  );
}

const AVATAR_TONES = ["bg-brand-50 text-brand-700", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-800", "bg-violet-50 text-violet-700", "bg-sky-50 text-sky-700", "bg-rose-50 text-rose-700"];
export function Avatar({ name, className }: { name: string; className?: string }) {
  const n = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length;
  return <span className={clsx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-1 ring-black/[0.04] ring-inset", AVATAR_TONES[n], className ?? "size-9 text-[13px]")}>{initials(name)}</span>;
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center justify-center rounded-[28%] bg-brand-500", className)} aria-hidden>
      <svg viewBox="0 0 32 32" className="size-full"><path d="M16 23V10.5c-2.2-1.6-5-1.8-8-.9V21c3-.9 5.8-.7 8 2Zm0 0V10.5c2.2-1.6 5-1.8 8-.9V21c-3-.9-5.8-.7-8 2Z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /></svg>
    </span>
  );
}

/** Underline tabs. Scrolls horizontally on narrow screens instead of wrapping. */
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number; tone?: "warn" | "danger" }[] }) {
  return (
    <div className="mb-5 border-b border-line">
      <div className="-mb-px flex gap-5 overflow-x-auto [scrollbar-width:none]" role="tablist">
        {tabs.map((t) => {
          const active = t.value === value;
          return (
            <button key={t.value} role="tab" aria-selected={active} onClick={() => onChange(t.value)}
              className={clsx("flex shrink-0 items-center gap-1.5 border-b-2 pt-1 pb-2.5 text-sm font-medium transition-colors", active ? "border-brand-500 text-fg" : "border-transparent text-fg-muted hover:border-line-strong hover:text-fg")}>
              {t.label}
              {t.count !== undefined && <span className={clsx("rounded-full px-1.5 py-px text-[11.5px] font-medium tabular-nums", t.count && t.tone === "danger" ? "bg-red-50 text-red-700" : t.count && t.tone === "warn" ? "bg-amber-50 text-amber-800" : active ? "bg-brand-50 text-brand-700" : "bg-subtle text-fg-muted")}>{t.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Container for list filters: one row on desktop, stacked on phones. */
export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx("mb-4 grid gap-2.5", className)}>{children}</div>;
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const t = setTimeout(() => onChange(draft.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint" />
      <input type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input pl-9" />
    </div>
  );
}

export function Pagination({ page, pageCount, total, onPage }: { page: number; pageCount: number; total: number; onPage: (p: number) => void }) {
  if (pageCount <= 1) return null;
  return (
    <nav className="mt-4 flex items-center justify-between gap-3 text-[13px] text-fg-muted" aria-label="Pagination">
      <span>Page <b className="font-medium text-fg">{page}</b> of {pageCount} <span className="hidden sm:inline">· {total} total</span></span>
      <div className="flex gap-2">
        <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" /> <span className="hidden sm:inline">Previous</span></button>
        <button className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}><span className="hidden sm:inline">Next</span> <ChevronRight className="size-4" /></button>
      </div>
    </nav>
  );
}

/** Responsive table: real table on md+, stacked cards on phones. */
export function DataTable<T>({ rows, columns, rowKey, mobile, onRowClick }: { rows: T[]; rowKey: (r: T) => string; columns: { header: string; cell: (r: T) => React.ReactNode; className?: string; width?: string }[]; mobile: (r: T) => React.ReactNode; onRowClick?: (r: T) => void }) {
  return (
    <>
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full table-fixed text-sm">
          <colgroup>{columns.map((c, i) => <col key={i} style={c.width ? { width: c.width } : undefined} />)}</colgroup>
          <thead className="table-head"><tr>{columns.map((c, i) => <th key={i} scope="col" className={clsx("px-4 py-2.5 font-medium first:pl-5 last:pr-5", c.className)}>{c.header}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={rowKey(r)} className={clsx("table-row", onRowClick && "cursor-pointer")} onClick={onRowClick ? (e) => { if (!(e.target as HTMLElement).closest("a,button,select,input")) onRowClick(r); } : undefined}>
                {columns.map((c, i) => <td key={i} className={clsx("px-4 py-3 align-middle first:pl-5 last:pr-5", c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="card divide-y divide-line overflow-hidden md:hidden">{rows.map((r) => <li key={rowKey(r)} className="p-4 active:bg-hover">{mobile(r)}</li>)}</ul>
    </>
  );
}
