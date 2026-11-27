import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import {
  AlertTriangle, Bell, CalendarDays, ChevronRight, ChevronsLeft, ChevronsRight, Clock, Inbox, KeyRound, Layers, LayoutDashboard, LogOut,
  MailWarning, Menu, Search, Settings, Users, X,
} from "lucide-react";
import { useAuth, useConfig } from "@/lib/auth";
import { useDashboard, useNotifications } from "@/api/hooks";
import { Avatar, BrandMark } from "../ui/data";
import { usePopover } from "../ui/overlay";
import { GlobalSearch } from "./GlobalSearch";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/groups", label: "Groups", icon: Layers },
  { to: "/lessons", label: "Lessons", icon: CalendarDays },
  { to: "/instructors", label: "Instructors", icon: Users },
  { to: "/submissions", label: "Topic Submissions", icon: Inbox, badge: true },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

/** Breadcrumb from the current path: section › page. */
function useCrumbs() {
  const { pathname, search } = useLocation();
  const [, section, id, action] = pathname.split("/");
  const top = NAV.find((n) => n.to !== "/" && n.to === `/${section}`);
  if (!top) return [{ label: "Dashboard" }];
  const crumbs: { label: string; to?: string }[] = [{ label: top.label, to: top.to }];
  if (id === "new") crumbs.push({ label: section === "lessons" ? "New lesson" : "New instructor" });
  else if (id === "record") crumbs.push({ label: "Record submission" });
  else if (id) crumbs.push({ label: action === "edit" ? "Edit" : section === "submissions" ? "Review" : "Details" });
  else if (section === "settings") {
    const tab = new URLSearchParams(search).get("tab");
    if (tab) crumbs.push({ label: tab[0].toUpperCase() + tab.slice(1) });
  }
  if (crumbs.length === 1) delete crumbs[0].to;
  return crumbs;
}

function readCollapsed() {
  try {
    return localStorage.getItem("ala.sidebar") === "collapsed";
  } catch {
    return false;
  }
}

export function AdminLayout() {
  const { user, signOut } = useAuth();
  const config = useConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const dash = useDashboard();
  const failed = useNotifications({ view: "history", status: "FAILED", pageSize: 5 });
  const submitted = dash.data?.submissionStatus.SUBMITTED ?? 0;
  const overdue = dash.data?.submissionStatus.OVERDUE ?? 0;
  const failedCount = failed.data?.counts.FAILED ?? 0;
  const attention = submitted + overdue + failedCount;
  const crumbs = useCrumbs();

  useEffect(() => setDrawer(false), [location.pathname]);
  useEffect(() => {
    try {
      localStorage.setItem("ala.sidebar", collapsed ? "collapsed" : "expanded");
    } catch {
      /* storage unavailable */
    }
  }, [collapsed]);
  const doSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const navList = (compact: boolean) => (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon, end, badge }) => (
        <NavLink key={to} to={to} end={end} data-tip={compact ? label : undefined}
          className={({ isActive }) => clsx("group relative flex h-9 items-center gap-3 rounded-lg text-sm font-medium transition-colors", compact ? "tip tip-r justify-center" : "px-2.5", isActive ? "bg-brand-50 text-brand-700" : "text-fg-muted hover:bg-subtle hover:text-fg")}>
          {({ isActive }) => (
            <>
              <Icon className={clsx("size-[18px] shrink-0", isActive ? "text-brand-600" : "text-fg-faint group-hover:text-fg-muted")} strokeWidth={1.8} />
              {!compact && <span className="flex-1 truncate">{label}</span>}
              {badge && submitted + overdue > 0 && (compact
                ? <span className="absolute top-1.5 right-2 size-2 rounded-full bg-amber-500 ring-2 ring-surface" aria-label={`${submitted + overdue} need attention`} />
                : <span className="rounded-full bg-amber-50 px-1.5 py-px text-[11.5px] font-semibold text-amber-800 tabular-nums ring-1 ring-amber-200/80 ring-inset" title="Waiting for review or overdue">{submitted + overdue}</span>)}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const brand = (compact: boolean) => (
    <Link to="/" className={clsx("flex min-w-0 items-center gap-2.5 rounded-lg", compact && "justify-center")}>
      <BrandMark className="size-8 shrink-0" />
      {!compact && <div className="min-w-0 leading-tight"><p className="truncate text-sm font-semibold text-fg">{config.academyName}</p><p className="truncate text-[12px] text-fg-muted">Lesson Assistant</p></div>}
    </Link>
  );

  return (
    <div className={clsx("min-h-dvh md:pl-[var(--sidebar-w)]", "md:[--sidebar-w:64px]", collapsed ? "lg:[--sidebar-w:64px]" : "lg:[--sidebar-w:248px]")}>
      {/* Sidebar: icon rail on tablets, full or collapsed on desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] flex-col border-r border-line bg-surface md:flex">
        <div className={clsx("flex h-14 shrink-0 items-center border-b border-line", collapsed ? "justify-center px-2" : "px-4 lg:px-4")}>
          <div className="lg:hidden">{brand(true)}</div>
          <div className="hidden w-full lg:block">{brand(collapsed)}</div>
        </div>
        <div className="flex-1 px-3 py-4">
          <div className="lg:hidden">{navList(true)}</div>
          <div className="hidden lg:block">
            {!collapsed && <p className="section-title mb-2 px-2.5">Workspace</p>}
            {navList(collapsed)}
          </div>
        </div>
        <div className="hidden border-t border-line p-3 lg:block">
          <button className={clsx("flex h-9 w-full items-center gap-3 rounded-lg text-[13px] font-medium text-fg-muted hover:bg-subtle hover:text-fg", collapsed ? "tip tip-r justify-center" : "px-2.5")} data-tip={collapsed ? "Expand sidebar" : undefined}
            onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
            {collapsed ? <ChevronsRight className="size-[18px]" /> : <><ChevronsLeft className="size-[18px]" /> Collapse</>}
          </button>
        </div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur-[2px] sm:px-5 lg:px-8">
        <button className="icon-btn size-9 md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><Menu className="size-5" /></button>
        <div className="md:hidden">{brand(true)}</div>
        <nav aria-label="Breadcrumb" className="ml-1 hidden min-w-0 items-center gap-1.5 text-sm sm:flex md:ml-0">
          {crumbs.map((c, i) => (
            <span key={i} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-fg-faint" />}
              {c.to ? <Link to={c.to} className="truncate text-fg-muted hover:text-fg">{c.label}</Link> : <span className="truncate font-medium text-fg" aria-current="page">{c.label}</span>}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex flex-1 items-center justify-end gap-1.5 md:gap-3">
          <GlobalSearch mobileOpen={searchOpen} onMobileClose={() => setSearchOpen(false)} />
          <button className="icon-btn size-9 md:hidden" onClick={() => setSearchOpen(true)} aria-label="Search"><Search className="size-[18px]" /></button>
          <AttentionMenu submitted={submitted} overdue={overdue} failed={failedCount} total={attention} devMode={dash.data?.email.mode === "dev"} scheduled={dash.data?.scheduledNotifications ?? 0} />
          <UserMenu name={user?.name ?? ""} email={user?.email ?? ""} onSignOut={doSignOut} />
        </div>
      </header>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[#101828]/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-pop">
            <div className="flex h-14 items-center justify-between border-b border-line px-4">{brand(false)}<button className="icon-btn" onClick={() => setDrawer(false)} aria-label="Close menu"><X className="size-5" /></button></div>
            <div className="flex-1 overflow-y-auto px-3 py-4">{navList(false)}</div>
            <div className="border-t border-line p-3">
              <div className="mb-1 flex items-center gap-3 px-2.5 py-2">
                <Avatar name={user?.name ?? "?"} className="size-8 text-[12px]" />
                <div className="min-w-0 leading-tight"><p className="truncate text-sm font-medium">{user?.name}</p><p className="truncate text-[12px] text-fg-muted">{user?.email}</p></div>
              </div>
              <button className="btn btn-ghost w-full justify-start px-2.5" onClick={doSignOut}><LogOut className="size-4" /> Sign out</button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8"><Outlet /></main>
    </div>
  );
}

function AttentionMenu({ submitted, overdue, failed, total, devMode, scheduled }: { submitted: number; overdue: number; failed: number; total: number; devMode: boolean; scheduled: number }) {
  const p = usePopover();
  const rows = [
    { to: "/submissions?status=SUBMITTED", icon: <Inbox />, label: "Topics waiting for review", n: submitted, tone: "text-brand-600 bg-brand-50" },
    { to: "/submissions?status=OVERDUE", icon: <AlertTriangle />, label: "Overdue topics", n: overdue, tone: "text-red-600 bg-red-50" },
    { to: "/notifications?view=history&status=FAILED", icon: <MailWarning />, label: "Emails that failed", n: failed, tone: "text-red-600 bg-red-50" },
    { to: "/notifications", icon: <Clock />, label: "Emails scheduled", n: scheduled, tone: "text-fg-muted bg-subtle" },
  ];
  return (
    <div ref={p.ref} className="relative">
      <button className="icon-btn relative size-9" onClick={() => p.setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={p.open} aria-label={total ? `${total} items need attention` : "Notifications"}>
        <Bell className="size-[18px]" />
        {total > 0 && <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] leading-4 font-semibold text-white ring-2 ring-surface">{total > 99 ? "99+" : total}</span>}
      </button>
      {p.open && (
        <div className="menu right-0 w-80 max-w-[calc(100vw-1.5rem)] p-0" role="menu">
          <p className="border-b border-line px-4 py-3 text-sm font-semibold">Needs attention</p>
          <div className="p-1.5">
            {rows.map((r) => (
              <Link key={r.to} to={r.to} role="menuitem" onClick={() => p.setOpen(false)} className="flex items-center gap-3 rounded-md px-2.5 py-2 text-[13.5px] hover:bg-subtle">
                <span className={clsx("flex size-7 items-center justify-center rounded-md [&>svg]:size-4", r.tone)}>{r.icon}</span>
                <span className="flex-1 text-fg">{r.label}</span>
                <span className={clsx("font-semibold tabular-nums", r.n ? "text-fg" : "text-fg-faint")}>{r.n}</span>
              </Link>
            ))}
          </div>
          {devMode && (
            <Link to="/settings?tab=email" onClick={() => p.setOpen(false)} className="flex items-start gap-2.5 rounded-b-lg border-t border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 hover:bg-amber-100/70">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <span>Email is in development mode — emails are logged on the server, not delivered.</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu({ name, email, onSignOut }: { name: string; email: string; onSignOut: () => void }) {
  const p = usePopover();
  return (
    <div ref={p.ref} className="relative">
      <button className="flex items-center gap-2 rounded-full p-0.5 hover:bg-subtle sm:rounded-lg sm:py-1 sm:pr-2 sm:pl-1" onClick={() => p.setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={p.open} aria-label="Account menu">
        <Avatar name={name || "?"} className="size-8 text-[12px]" />
        <span className="hidden max-w-32 truncate text-sm font-medium text-fg lg:block">{name}</span>
      </button>
      {p.open && (
        <div className="menu right-0 w-60" role="menu">
          <div className="px-2.5 pt-1.5 pb-2"><p className="truncate text-sm font-medium">{name}</p><p className="truncate text-[12.5px] text-fg-muted">{email}</p><p className="mt-1 text-[11.5px] text-fg-faint">Administrator</p></div>
          <div className="menu-sep" />
          <Link to="/settings?tab=account" role="menuitem" className="menu-item" onClick={() => p.setOpen(false)}><KeyRound /> Change password</Link>
          <Link to="/settings" role="menuitem" className="menu-item" onClick={() => p.setOpen(false)}><Settings /> Settings</Link>
          <div className="menu-sep" />
          <button role="menuitem" className="menu-item" onClick={() => { p.setOpen(false); onSignOut(); }}><LogOut /> Sign out</button>
        </div>
      )}
    </div>
  );
}
