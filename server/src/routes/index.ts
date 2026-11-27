// REST API routes. Every route below /api (except auth entry points and health) requires a session;
// admin routes additionally require the ADMIN role, portal routes the INSTRUCTOR role.
import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { sql } from "drizzle-orm";
import { db } from "../db/client";
import { requireAdmin, requireAuth, requireInstructor } from "../middleware/auth";
import * as auth from "../controllers/auth.controller";
import * as lessons from "../controllers/lessons.controller";
import * as instructors from "../controllers/instructors.controller";
import * as submissions from "../controllers/submissions.controller";
import * as notifications from "../controllers/notifications.controller";
import * as settings from "../controllers/settings.controller";
import * as portal from "../controllers/portal.controller";
import * as groupsCtl from "../controllers/groups.controller";

// Failed attempts are what matter for brute-force protection; successful sign-ins don't use up the budget.
const limiter = (max: number, opts: { onlyFailures?: boolean } = {}) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: max,
    skipSuccessfulRequests: Boolean(opts.onlyFailures),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.email ?? "").toLowerCase().slice(0, 254)}`,
    handler: (_req, res) => res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many attempts. Please wait 15 minutes and try again." } }),
  });

export const api = Router();

api.get("/health", async (_req, res) => {
  try {
    await db.execute(sql`select 1`);
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

// ---- auth (public entry points are rate limited) ----
api.post("/auth/login", limiter(10, { onlyFailures: true }), auth.login);
api.post("/auth/forgot-password", limiter(5), auth.forgotPassword);
api.get("/auth/token", limiter(30), auth.tokenInfo);
api.post("/auth/set-password", limiter(10), auth.setPassword);
api.post("/auth/logout", auth.logout);
api.get("/auth/me", requireAuth, auth.me);
api.put("/auth/password", requireAuth, limiter(10), auth.changePassword);

// ---- instructor portal ----
const p = Router();
p.use(requireInstructor);
p.get("/lessons", portal.lessons);
p.get("/lessons/:lessonId", portal.lesson);
p.put("/lessons/:lessonId/submission", portal.submit);
api.use("/portal", p);

// ---- admin ----
const a = Router();
a.use(requireAdmin);
a.get("/dashboard", settings.getDashboard);

a.get("/lessons", lessons.list);
a.get("/lessons/options", lessons.options);
a.post("/lessons", lessons.create);
a.get("/lessons/:id", lessons.get);
a.patch("/lessons/:id", lessons.update);
a.delete("/lessons/:id", lessons.remove);
a.put("/lessons/:id/instructor", lessons.assign);

a.get("/groups", groupsCtl.list);
a.get("/groups/options", groupsCtl.options);
a.post("/groups", groupsCtl.create);
a.get("/groups/:id", groupsCtl.get);
a.patch("/groups/:id", groupsCtl.update);
a.delete("/groups/:id", groupsCtl.remove);

a.get("/instructors", instructors.list);
a.get("/instructors/options", instructors.options);
a.post("/instructors", instructors.create);
a.get("/instructors/:id", instructors.get);
a.patch("/instructors/:id", instructors.update);
a.delete("/instructors/:id", instructors.remove);
a.post("/instructors/:id/invite", instructors.invite);

a.get("/submissions", submissions.list);
a.get("/submissions/counts", submissions.counts);
a.post("/submissions", submissions.create);
a.get("/submissions/:id", submissions.get);
a.patch("/submissions/:id", submissions.update);
a.delete("/submissions/:id", submissions.remove);
a.post("/submissions/:id/approve", submissions.approve);
a.post("/submissions/:id/request-revision", submissions.requestRevision);

a.get("/notifications", notifications.list);
a.post("/notifications", notifications.create);
a.get("/notifications/:id", notifications.get);
a.patch("/notifications/:id", notifications.update);
a.delete("/notifications/:id", notifications.remove);
a.post("/notifications/:id/cancel", notifications.cancel);
a.post("/notifications/:id/retry", notifications.retry);

a.get("/settings", settings.get);
a.patch("/settings", settings.update);
a.get("/settings/email", settings.email);
a.post("/settings/test-email", limiter(20), settings.testEmail);
api.use(a);
