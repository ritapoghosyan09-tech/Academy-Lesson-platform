import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, MoreHorizontal, X } from "lucide-react";
import { Button } from "./button";

export function Modal({ open, onClose, title, children, footer, wide, busy }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };
  // Focus the first field once when the dialog opens (not on every keystroke).
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>("input,select,textarea,[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !latest.current.busy && latest.current.onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#101828]/40" onClick={() => !busy && onClose()} />
      <div ref={ref} className={clsx("relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border border-line bg-surface shadow-pop sm:rounded-xl", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close"><X className="size-4" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 rounded-b-xl border-t border-line bg-hover px-5 py-3 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel, busy, tone = "danger" }: { open: boolean; title: string; children: React.ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; busy?: boolean; tone?: "danger" | "primary" }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const latest = useRef({ busy, onCancel });
  latest.current = { busy, onCancel };
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !latest.current.busy && latest.current.onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="absolute inset-0 bg-[#101828]/40" onClick={() => !busy && onCancel()} />
      <div className="relative w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-pop sm:p-6">
        {tone === "danger" && <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-red-50 text-red-600 ring-8 ring-red-50/50"><AlertTriangle className="size-5" /></div>}
        <h2 id="confirm-title" className="text-base font-semibold">{title}</h2>
        <div className="mt-1.5 text-sm leading-relaxed text-fg-muted">{children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant={tone === "danger" ? "danger-solid" : "primary"} onClick={onConfirm} loading={busy}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/** Open/close state for a popover that closes on outside click and Escape. */
export function usePopover<T extends HTMLElement = HTMLDivElement>() {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen, ref };
}

/** Small "more actions" dropdown menu. */
export function Dropdown({ label = "More actions", items }: { label?: string; items: ({ label: string; icon?: React.ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean } | false | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const list = items.filter(Boolean) as Exclude<(typeof items)[number], false | null | undefined>[];
  if (!list.length) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}><MoreHorizontal className="size-4" /></button>
      {open && (
        <div className="menu right-0" role="menu">
          {list.map((it) => (
            <button key={it.label} role="menuitem" disabled={it.disabled} className={clsx("menu-item", it.danger && "!text-red-600 hover:!bg-red-50 [&>svg]:!text-red-500")} onClick={() => { setOpen(false); it.onSelect(); }}>
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
