import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import type { ZodType } from "zod";
import { AlertCircle } from "lucide-react";
import { fieldErrors } from "@shared/schemas";
import { ApiError } from "@/api/client";
import { useToast } from "./feedback";

/** Form state: values, per-field errors (client + server), busy flag, unsaved-changes guard. */
export function useForm<V extends Record<string, unknown>>(initial: V, opts: { guard?: boolean } = {}) {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!opts.guard || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, opts.guard]);

  const set = useCallback(<K extends keyof V>(key: K, value: V[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setDirty(true);
    setErrors((e) => {
      if (!e[key as string]) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  }, []);
  const update = useCallback((fn: (v: V) => V) => {
    setValues(fn);
    setDirty(true);
  }, []);
  const clearError = (key: string) => setErrors((e) => {
    if (!e[key]) return e;
    const next = { ...e };
    delete next[key];
    return next;
  });

  function focusFirst(errs: Record<string, string>) {
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(Object.keys(errs)[0] ?? "")}"]`) ?? document.querySelector<HTMLElement>("[aria-invalid='true']");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => el?.focus({ preventScroll: true }), 250);
    });
  }

  async function submit<T>(schema: ZodType | null, payload: unknown, send: () => Promise<T>): Promise<T | undefined> {
    setFormError(null);
    if (schema) {
      const r = schema.safeParse(payload);
      if (!r.success) {
        const errs = fieldErrors(r.error);
        setErrors(errs);
        const n = Object.keys(errs).length;
        setFormError(`Please fix ${n} field${n === 1 ? "" : "s"} before continuing.`);
        focusFirst(errs);
        return undefined;
      }
    }
    setErrors({});
    setBusy(true);
    try {
      const out = await send();
      setDirty(false);
      return out;
    } catch (e) {
      const err = e as ApiError;
      if (err.fields) {
        setErrors(err.fields);
        focusFirst(err.fields);
      }
      setFormError(err.message);
      toast.error(err.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const props = (key: string) => ({ "data-field": key, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${key}-error` : undefined });
  const cls = (key: string, extra?: string) => clsx("input", errors[key] && "input-error", extra);
  return { values, set, update, setValues, errors, setErrors, clearError, formError, setFormError, busy, dirty, setDirty, submit, props, cls };
}

export function Field({ id, label, error, hint, children, className, required }: { id?: string; label: React.ReactNode; error?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}{required && <span className="text-red-500" aria-hidden> *</span>}</label>
      {children}
      {error ? <p id={id ? `${id}-error` : undefined} className="field-error">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className="field-error">{message}</p> : null;
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-[13.5px] text-red-800">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
      {message}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: React.ReactNode; disabled?: boolean; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p id={`${id}-label`} className="text-sm font-medium text-fg">{label}</p>
        {description && <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>}
      </div>
      <button type="button" role="switch" id={id} aria-checked={checked} aria-labelledby={`${id}-label`} disabled={disabled} onClick={() => onChange(!checked)}
        className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand-500" : "bg-gray-200 hover:bg-gray-300")}>
        <span className={clsx("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform", checked && "translate-x-4")} />
      </button>
    </div>
  );
}

export function StickyActions({ children, note }: { children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="fixed right-0 bottom-[var(--bottom-offset)] left-0 z-20 md:left-[var(--sidebar-w)] border-t border-line bg-surface/95 shadow-[0_-4px_12px_-6px_rgb(16_24_40/0.08)]">
      <div className="mx-auto flex max-w-[1200px] items-center justify-end gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <p className="mr-auto hidden text-[13px] text-fg-muted md:block">{note}</p>
        {children}
      </div>
    </div>
  );
}
