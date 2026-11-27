import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, MailCheck } from "lucide-react";
import { forgotPasswordSchema, setPasswordSchema } from "@shared/schemas";
import type { MeResponse } from "@shared/types";
import { api } from "@/api/client";
import { AuthLayout } from "@/components/layout/PortalLayout";
import { Button } from "@/components/ui/button";
import { Spinner, Notice } from "@/components/ui/feedback";
import { Field, FormError, useForm } from "@/components/ui/form";

export function ForgotPasswordPage() {
  const f = useForm({ email: "" });
  const [sent, setSent] = useState(false);
  return (
    <AuthLayout title="Reset your password" subtitle="We’ll email you a link to choose a new password.">
      {sent ? (
        <div className="text-center">
          <MailCheck className="mx-auto mb-3 size-8 text-emerald-600" />
          <p className="text-sm text-fg-muted">If an account exists for <span className="text-fg">{f.values.email}</span>, a reset link is on its way. It’s valid for 24 hours.</p>
          <Link to="/login" className="btn btn-secondary mt-6">Back to sign in</Link>
        </div>
      ) : (
        <form noValidate className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          if (await f.submit(forgotPasswordSchema, f.values, () => api("/auth/forgot-password", { body: f.values }))) setSent(true);
        }}>
          <FormError message={f.formError} />
          <Field id="email" label="Email" error={f.errors.email}>
            <input id="email" type="email" autoComplete="username" className={f.cls("email")} value={f.values.email} onChange={(e) => f.set("email", e.target.value)} {...f.props("email")} />
          </Field>
          <Button type="submit" variant="primary" loading={f.busy} className="h-10 w-full">Send reset link</Button>
          <p className="text-center text-[13px]"><Link to="/login" className="link">Back to sign in</Link></p>
        </form>
      )}
    </AuthLayout>
  );
}

/** Used for both instructor invitations (/accept-invite) and password resets (/reset-password). */
export function SetPasswordPage({ mode }: { mode: "invite" | "reset" }) {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const info = useQuery({ queryKey: ["token", token], queryFn: () => api<{ valid: boolean; email?: string; purpose?: string }>("/auth/token", { query: { token } }), enabled: token.length > 20, retry: false });
  const f = useForm({ password: "", confirmPassword: "" });
  const title = mode === "invite" ? "Activate your account" : "Choose a new password";

  if (!token || token.length <= 20 || (info.data && !info.data.valid)) {
    return (
      <AuthLayout title={title}>
        <Notice tone="warn">This link is invalid or has expired. Ask the academy administrator to send a new {mode === "invite" ? "invitation" : "link"}{mode === "reset" ? <>, or <Link className="underline" to="/forgot-password">request another reset</Link></> : null}.</Notice>
        <Link to="/login" className="btn btn-secondary mt-5 w-full">Go to sign in</Link>
      </AuthLayout>
    );
  }
  if (info.isLoading) return <AuthLayout title={title}><div className="flex justify-center py-6"><Spinner className="size-5 text-brand-600" /></div></AuthLayout>;

  return (
    <AuthLayout title={title} subtitle={info.data?.email ? `for ${info.data.email}` : undefined}>
      <form noValidate className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const body = { token, ...f.values };
        const me = await f.submit(setPasswordSchema, body, () => api<MeResponse>("/auth/set-password", { body }));
        if (me) {
          qc.setQueryData(["me"], me);
          navigate(me.user.role === "ADMIN" ? "/" : "/portal", { replace: true });
        }
      }}>
        <FormError message={f.formError} />
        {mode === "invite" && <p className="flex items-start gap-2 text-[13px] text-fg-muted"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />You’ll use this account to see your assigned lessons and submit lesson topics.</p>}
        <Field id="password" label="New password" error={f.errors.password} hint="At least 10 characters.">
          <input id="password" type="password" autoComplete="new-password" autoFocus className={f.cls("password")} value={f.values.password} onChange={(e) => f.set("password", e.target.value)} {...f.props("password")} />
        </Field>
        <Field id="confirmPassword" label="Confirm password" error={f.errors.confirmPassword}>
          <input id="confirmPassword" type="password" autoComplete="new-password" className={f.cls("confirmPassword")} value={f.values.confirmPassword} onChange={(e) => f.set("confirmPassword", e.target.value)} {...f.props("confirmPassword")} />
        </Field>
        <Button type="submit" variant="primary" loading={f.busy} icon={<KeyRound className="size-4" />} className="h-10 w-full">{mode === "invite" ? "Activate account" : "Save new password"}</Button>
      </form>
    </AuthLayout>
  );
}
