import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { BookOpen, KeyRound, LogOut, UserRound } from "lucide-react";
import { useAuth, useConfig } from "@/lib/auth";
import { Avatar, BrandMark } from "../ui/data";
import { usePopover } from "../ui/overlay";

const NAV = [
  { to: "/portal", label: "My lessons", icon: BookOpen, end: true },
  { to: "/portal/account", label: "Account", icon: UserRound },
];

/** Instructor portal: a simple top bar on desktop, a bottom tab bar on phones. */
export function PortalLayout() {
  const { user, signOut } = useAuth();
  const config = useConfig();
  const navigate = useNavigate();
  const menu = usePopover();
  const doSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };
  const topLink = ({ isActive }: { isActive: boolean }) =>
    clsx("flex h-14 items-center gap-2 border-b-2 px-1 text-sm font-medium transition-colors", isActive ? "border-brand-500 text-fg" : "border-transparent text-fg-muted hover:text-fg");

  return (
    <div className="min-h-dvh [--bottom-offset:64px] sm:[--bottom-offset:0px]">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-6 px-4 sm:px-6">
          <Link to="/portal" className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8 shrink-0" />
            <div className="min-w-0 leading-tight"><p className="truncate text-sm font-semibold">{config.academyName}</p><p className="text-[12px] text-fg-muted">Instructor portal</p></div>
          </Link>
          <nav className="hidden h-14 items-center gap-5 sm:flex" aria-label="Portal">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={topLink}>{n.label}</NavLink>)}
          </nav>
          <div ref={menu.ref} className="relative ml-auto">
            <button className="flex items-center gap-2 rounded-full p-0.5 hover:bg-subtle sm:rounded-lg sm:py-1 sm:pr-2 sm:pl-1" onClick={() => menu.setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menu.open} aria-label="Account menu">
              <Avatar name={user?.name ?? "?"} className="size-8 text-[12px]" />
              <span className="hidden max-w-36 truncate text-sm font-medium sm:block">{user?.name}</span>
            </button>
            {menu.open && (
              <div className="menu right-0 w-60" role="menu">
                <div className="px-2.5 pt-1.5 pb-2"><p className="truncate text-sm font-medium">{user?.name}</p><p className="truncate text-[12.5px] text-fg-muted">{user?.email}</p></div>
                <div className="menu-sep" />
                <Link to="/portal/account" role="menuitem" className="menu-item" onClick={() => menu.setOpen(false)}><KeyRound /> Change password</Link>
                <button role="menuitem" className="menu-item" onClick={() => { menu.setOpen(false); doSignOut(); }}><LogOut /> Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 sm:pb-12"><Outlet /></main>

      {/* Phone tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-2 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Portal">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => clsx("flex flex-col items-center justify-center gap-1 text-[11.5px] font-medium", isActive ? "text-brand-600" : "text-fg-muted")}>
            <Icon className="size-5" strokeWidth={1.8} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const config = useConfig();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandMark className="mb-5 size-11" />
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-fg-muted">{subtitle}</p>}
        </div>
        <div className="card p-6 sm:p-8">{children}</div>
        <p className="mt-6 text-center text-[12.5px] text-fg-faint">{config.academyName} · Lesson Assistant</p>
      </div>
    </div>
  );
}
