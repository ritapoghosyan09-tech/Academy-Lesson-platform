import { createContext, useCallback, useContext, useState } from "react";
import clsx from "clsx";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, RotateCcw, X } from "lucide-react";

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)} aria-hidden />;
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center" aria-busy="true" aria-label="Loading">
      <Spinner className="size-6 text-brand-500" />
    </div>
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card divide-y divide-line overflow-hidden" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="flex-1 space-y-2"><div className="skeleton h-3.5 w-2/3" /><div className="skeleton h-3 w-1/3" /></div>
          <div className="skeleton h-5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonPage() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton mb-2 h-3 w-24" />
      <div className="skeleton mb-7 h-7 w-72 max-w-full" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="card h-24 p-4"><div className="skeleton h-3 w-1/2" /><div className="skeleton mt-4 h-6 w-1/4" /></div>)}
      </div>
      <SkeletonRows rows={4} />
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted shadow-xs [&>svg]:size-5">{icon}</div>
      <h3 className="text-[15px] font-semibold text-fg">{title}</h3>
      {children && <div className="mt-1 max-w-sm text-sm text-fg-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "This couldn’t be loaded" }: { error?: unknown; onRetry?: () => void; title?: string }) {
  const msg = error instanceof Error ? error.message : "The server didn’t respond as expected.";
  return (
    <div className="card mx-auto my-6 max-w-lg p-8 text-center" role="alert">
      <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-lg bg-red-50 text-red-600"><AlertTriangle className="size-5" /></div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1.5 text-sm text-fg-muted">{msg}</p>
      {onRetry && <button onClick={onRetry} className="btn btn-secondary mt-5"><RotateCcw className="size-4" /> Try again</button>}
    </div>
  );
}

const NOTICE = {
  info: ["border-brand-100 bg-brand-50/70 text-[#28407f]", "text-brand-600", Info],
  warn: ["border-amber-200 bg-amber-50 text-amber-900", "text-amber-600", AlertTriangle],
  danger: ["border-red-200 bg-red-50 text-red-800", "text-red-600", AlertCircle],
  success: ["border-emerald-200 bg-emerald-50 text-emerald-900", "text-emerald-600", CheckCircle2],
} as const;

/** Inline alert. Pass `icon={null}` to hide the default icon. */
export function Notice({ tone = "info", icon, children, title }: { tone?: "info" | "warn" | "danger" | "success"; icon?: React.ReactNode; children: React.ReactNode; title?: React.ReactNode }) {
  const [cls, iconCls, Icon] = NOTICE[tone];
  return (
    <div className={clsx("flex items-start gap-3 rounded-lg border px-3.5 py-3 text-[13.5px] leading-relaxed", cls)} role={tone === "danger" ? "alert" : undefined}>
      {icon !== null && <span className={clsx("mt-0.5 shrink-0 [&>svg]:size-4", iconCls)}>{icon ?? <Icon />}</span>}
      <div className="min-w-0 flex-1">{title && <p className="font-semibold">{title}</p>}{children}</div>
    </div>
  );
}

// ---------- toasts ----------
type Toast = { id: number; kind: "success" | "error"; message: string };
const ToastCtx = createContext<(k: Toast["kind"], m: string) => void>(() => {});
export function useToast() {
  const push = useContext(ToastCtx);
  return { success: (m: string) => push("success", m), error: (m: string) => push("error", m) };
}
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setItems((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: Toast["kind"], message: string) => {
    const id = Date.now() + Math.random();
    setItems((t) => [...t.slice(-3), { id, kind, message }]);
    setTimeout(() => dismiss(id), kind === "error" ? 7000 : 4000);
  }, [dismiss]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-3 sm:top-4 sm:items-end sm:pr-5" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-line bg-surface px-3.5 py-3 text-[13.5px] text-fg shadow-pop">
            {t.kind === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />}
            <p className="flex-1 leading-snug">{t.message}</p>
            <button onClick={() => dismiss(t.id)} className="-m-1 rounded p-1 text-fg-faint hover:bg-subtle hover:text-fg" aria-label="Dismiss"><X className="size-3.5" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
