import { createContext, useContext, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import type { AppConfig, MeResponse, SessionUser } from "@shared/types";
import { api, ApiError, setUnauthorizedHandler } from "@/api/client";
import { FullPageSpinner } from "@/components/ui/feedback";

interface AuthState { user: SessionUser | null; config: AppConfig | null; loading: boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }
const Ctx = createContext<AuthState>(null as unknown as AuthState);

const FALLBACK: AppConfig = { academyName: "Academy", timeZone: "Asia/Yerevan", dateFormat: "DMY", timeFormat: "24h", defaultDeadlineDays: 3 };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<MeResponse>("/auth/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
  useEffect(() => setUnauthorizedHandler(() => qc.setQueryData(["me"], null)), [qc]);
  const value: AuthState = {
    user: me.data?.user ?? null,
    config: me.data?.config ?? null,
    loading: me.isLoading,
    refresh: () => qc.invalidateQueries({ queryKey: ["me"] }),
    signOut: async () => {
      await api("/auth/logout", { method: "POST" }).catch(() => undefined);
      // Mark the session as gone first (observers of ["me"] update), then drop cached data.
      // qc.clear() alone would detach the ["me"] observer and leave the UI signed in.
      qc.setQueryData(["me"], null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
export const useConfig = () => useContext(Ctx).config ?? FALLBACK;

/** Route guard. Unknown sessions go to /login (remembering where they were going). */
export function RequireRole({ role, children }: { role: "ADMIN" | "INSTRUCTOR"; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (user.role !== role) return <Navigate to={user.role === "ADMIN" ? "/" : "/portal"} replace />;
  return <>{children}</>;
}

/** Only same-app relative paths are accepted as redirect targets. */
export function safeNext(next: string | null) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\\\r\n]/.test(next)) return null;
  return next;
}
