import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import type { MeResponse } from "@shared/types";
import { api } from "@/api/client";
import { safeNext, useAuth } from "@/lib/auth";
import { AuthLayout } from "@/components/layout/PortalLayout";
import { Button } from "@/components/ui/button";
import { FullPageSpinner } from "@/components/ui/feedback";
import { useQueryClient } from "@tanstack/react-query";

export function LoginPage() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));

  if (loading) return <FullPageSpinner />;
  if (user) return <Navigate to={next ?? (user.role === "ADMIN" ? "/" : "/portal")} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError(null);
    try {
      const me = await api<MeResponse>("/auth/login", { body: { email, password } });
      qc.setQueryData(["me"], me);
      const target = next && (me.user.role === "ADMIN" ? !next.startsWith("/portal") : next.startsWith("/portal")) ? next : me.user.role === "ADMIN" ? "/" : "/portal";
      navigate(target, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Sign in" subtitle="Administrators and instructors use the same sign-in.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <label htmlFor="email" className="label">Email</label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint" />
            <input id="email" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={`input h-10 pl-9 ${error ? "input-error" : ""}`} />
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between"><label htmlFor="password" className="label mb-0">Password</label><Link to="/forgot-password" className="link text-[12.5px]">Forgot password?</Link></div>
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint" />
            <input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`input h-10 pr-11 pl-9 ${error ? "input-error" : ""}`} aria-invalid={Boolean(error)} aria-describedby={error ? "login-error" : undefined} />
            <button type="button" onClick={() => setShow((s) => !s)} className="icon-btn absolute top-1/2 right-1.5 -translate-y-1/2" aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
          {error && <p id="login-error" className="field-error">{error}</p>}
        </div>
        <Button type="submit" variant="primary" loading={busy} icon={<ArrowRight className="size-4" />} className="h-10 w-full">{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </AuthLayout>
  );
}
