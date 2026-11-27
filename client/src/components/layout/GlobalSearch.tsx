import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, CornerDownLeft, Inbox, Search, Users, X } from "lucide-react";
import type { InstructorSummary, LessonSummary, Paginated, SubmissionSummary } from "@shared/types";
import { api } from "@/api/client";
import { useFormat } from "@/lib/format";
import { LessonBadge, SubmissionBadge, InstructorBadge } from "../ui/data";
import { Spinner } from "../ui/feedback";

type Hit = { key: string; to: string; icon: React.ReactNode; title: string; sub: string; badge: React.ReactNode };

/** Searches lessons, instructors and topic submissions using the existing list endpoints. */
function useSearch(q: string) {
  const enabled = q.length >= 2;
  const opts = { query: { q, pageSize: 5 } };
  const lessons = useQuery({ queryKey: ["search", "lessons", q], queryFn: () => api<Paginated<LessonSummary>>("/lessons", { ...opts, query: { ...opts.query, when: "all" } }), enabled, staleTime: 10_000 });
  const instructors = useQuery({ queryKey: ["search", "instructors", q], queryFn: () => api<Paginated<InstructorSummary>>("/instructors", opts), enabled, staleTime: 10_000 });
  const subs = useQuery({ queryKey: ["search", "subs", q], queryFn: () => api<Paginated<SubmissionSummary>>("/submissions", opts), enabled, staleTime: 10_000 });
  return { enabled, loading: enabled && (lessons.isFetching || instructors.isFetching || subs.isFetching), lessons: lessons.data?.items ?? [], instructors: instructors.data?.items ?? [], subs: (subs.data?.items ?? []).filter((s) => s.title) };
}

export function GlobalSearch({ mobileOpen, onMobileClose }: { mobileOpen: boolean; onMobileClose: () => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const fmt = useFormat();
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const r = useSearch(debounced);

  const groups = useMemo(() => {
    const g: { label: string; hits: Hit[] }[] = [];
    if (r.lessons.length) g.push({ label: "Lessons", hits: r.lessons.map((l) => ({ key: "l" + l.id, to: `/lessons/${l.id}`, icon: <CalendarDays />, title: l.title, sub: [l.group?.name, l.startsAt ? fmt.date(l.startsAt) : "Not scheduled", l.instructor?.fullName ?? "Unassigned"].filter(Boolean).join(" · "), badge: <LessonBadge s={l.status} /> })) });
    if (r.instructors.length) g.push({ label: "Instructors", hits: r.instructors.map((i) => ({ key: "i" + i.id, to: `/instructors/${i.id}`, icon: <Users />, title: i.fullName, sub: i.specialization || i.email, badge: <InstructorBadge s={i.status} /> })) });
    if (r.subs.length) g.push({ label: "Topic submissions", hits: r.subs.map((s) => ({ key: "s" + s.id, to: `/submissions/${s.id}`, icon: <Inbox />, title: s.title ?? "", sub: s.lesson.title, badge: <SubmissionBadge s={s.status} /> })) });
    return g;
  }, [r.lessons, r.instructors, r.subs, fmt]);
  const flat = groups.flatMap((g) => g.hits);
  useEffect(() => setActive(0), [debounced]);

  // ⌘K / Ctrl+K focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (mobileOpen) setTimeout(() => inputRef.current?.focus(), 30);
  }, [mobileOpen]);
  useEffect(() => {
    const close = (e: MouseEvent) => !boxRef.current?.contains(e.target as Node) && setFocused(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function go(h: Hit) {
    navigate(h.to);
    setQ("");
    setFocused(false);
    inputRef.current?.blur();
    onMobileClose();
  }
  const show = (focused || mobileOpen) && q.trim().length >= 2;

  return (
    <div ref={boxRef} className={clsx(mobileOpen ? "fixed inset-x-0 top-0 z-50 border-b border-line bg-surface p-3 shadow-pop md:static md:border-0 md:p-0 md:shadow-none" : "hidden md:block", "md:relative md:w-full md:max-w-sm")}>
      <div className="relative flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint" />
          <input ref={inputRef} type="search" value={q} placeholder="Search lessons, instructors, topics…" aria-label="Search"
            className="input h-9 bg-hover pr-14 pl-9 shadow-none focus:bg-surface"
            onFocus={() => setFocused(true)} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, flat.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === "Enter" && flat[active]) { e.preventDefault(); go(flat[active]); }
              else if (e.key === "Escape") { setFocused(false); inputRef.current?.blur(); onMobileClose(); }
            }} />
          <span className="kbd pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 lg:inline">⌘K</span>
        </div>
        {mobileOpen && <button className="btn btn-ghost md:hidden" onClick={() => { setQ(""); onMobileClose(); }}><X className="size-4" /> Close</button>}
      </div>
      {show && (
        <div className="absolute inset-x-3 top-full z-50 mt-1.5 max-h-[70dvh] overflow-y-auto rounded-lg border border-line bg-surface p-1.5 shadow-pop md:inset-x-0" role="listbox" aria-label="Search results">
          {r.loading && !flat.length ? <div className="flex items-center gap-2 px-3 py-4 text-[13px] text-fg-muted"><Spinner /> Searching…</div>
            : !flat.length ? <p className="px-3 py-4 text-[13px] text-fg-muted">No matches for “{q.trim()}”.</p>
            : groups.map((g) => (
              <div key={g.label} className="py-1">
                <p className="section-title px-2.5 pt-1 pb-1.5">{g.label}</p>
                {g.hits.map((h) => {
                  const i = flat.indexOf(h);
                  return (
                    <button key={h.key} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(h)}
                      className={clsx("flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left", i === active ? "bg-subtle" : "")}>
                      <span className="text-fg-faint [&>svg]:size-4">{h.icon}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium text-fg">{h.title}</span><span className="block truncate text-[12px] text-fg-muted">{h.sub}</span></span>
                      <span className="hidden sm:block">{h.badge}</span>
                      {i === active && <CornerDownLeft className="hidden size-3.5 text-fg-faint sm:block" />}
                    </button>
                  );
                })}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
