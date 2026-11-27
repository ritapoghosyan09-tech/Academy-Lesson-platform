import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { ADMIN, activateInstructor, createInstructor, db, getApp, login, loginAdmin, resetDb, sql } from "./helpers";

beforeAll(resetDb);

describe("health & security basics", () => {
  it("health is public", async () => {
    const r = await request(getApp()).get("/api/health");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
  });

  it("protected endpoints need a session", async () => {
    for (const path of ["/api/dashboard", "/api/lessons", "/api/instructors", "/api/submissions", "/api/notifications", "/api/settings", "/api/portal/lessons", "/api/auth/me"]) {
      const r = await request(getApp()).get(path);
      expect(r.status, path).toBe(401);
      expect(r.body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("unknown API paths: 401 when signed out (nothing revealed), JSON 404 when signed in", async () => {
    expect((await request(getApp()).get("/api/nope")).status).toBe(401);
    const admin = await loginAdmin();
    const r = await admin.get("/api/nope");
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("NOT_FOUND");
  });

  it("blocks state-changing requests from other origins", async () => {
    const r = await request(getApp()).post("/api/auth/login").set("Origin", "https://evil.example").send({ email: ADMIN.email, password: ADMIN.password });
    expect(r.status).toBe(403);
    const ok = await request(getApp()).post("/api/auth/login").set("Origin", "http://localhost:5173").send({ email: ADMIN.email, password: ADMIN.password });
    expect(ok.status).toBe(200);
  });

  it("sets security headers and no x-powered-by", async () => {
    const r = await request(getApp()).get("/api/health");
    expect(r.headers["x-powered-by"]).toBeUndefined();
    expect(r.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("rejects malformed JSON and oversized bodies cleanly", async () => {
    const admin = await loginAdmin();
    const bad = await admin.post("/api/lessons").set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBeDefined();
    const big = await admin.post("/api/lessons").send({ title: "x", description: "a".repeat(300_000) });
    expect(big.status).toBe(413);
  });
});

describe("admin sign-in", () => {
  it("logs in, returns user + config, sets an httpOnly cookie", async () => {
    const r = await request(getApp()).post("/api/auth/login").send({ email: "ADMIN@test.local", password: ADMIN.password });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ email: ADMIN.email, role: "ADMIN", name: "Test Admin" });
    expect(r.body.config).toMatchObject({ academyName: "Test Academy", timeZone: "Asia/Yerevan" });
    const cookie = String(r.headers["set-cookie"]);
    expect(cookie).toMatch(/ala_sid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(JSON.stringify(r.body)).not.toMatch(/password|hash/i);
  });

  it("rejects a wrong password with the same message as an unknown email", async () => {
    const a = await request(getApp()).post("/api/auth/login").send({ email: ADMIN.email, password: "wrong-password" });
    const b = await request(getApp()).post("/api/auth/login").send({ email: "nobody@test.local", password: "wrong-password" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("validates login input", async () => {
    const r = await request(getApp()).post("/api/auth/login").send({ email: "not-an-email", password: "" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(r.body.error.fields)).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("stores only a hash of the session token", async () => {
    const r = await request(getApp()).post("/api/auth/login").send({ email: ADMIN.email, password: ADMIN.password });
    const token = String(r.headers["set-cookie"]).match(/ala_sid=([^;]+)/)![1];
    const rows = await db.execute<{ n: number }>(sql`select count(*)::int as n from sessions where id = ${decodeURIComponent(token)}`);
    expect(rows.rows[0].n).toBe(0);
  });

  it("logout ends the session", async () => {
    const a = await loginAdmin();
    expect((await a.get("/api/auth/me")).status).toBe(200);
    expect((await a.post("/api/auth/logout")).status).toBe(200);
    expect((await a.get("/api/auth/me")).status).toBe(401);
  });

  it("rate-limits repeated failed logins", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await request(getApp()).post("/api/auth/login").send({ email: "brute@test.local", password: "x" })).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("instructor accounts", () => {
  it("invite → set password → sign in → portal only", async () => {
    const admin = await loginAdmin();
    const inst = await createInstructor(admin, { email: "Invitee@Test.local" });
    const invites = await db.execute<{ status: string; body_text: string | null }>(sql`select status, body_text from notifications where type = 'ACCOUNT_INVITE' and instructor_id = ${inst.id}`);
    expect(invites.rows).toHaveLength(1);

    const agent = await activateInstructor(admin, inst.id, "my-secret-pass");
    const me = await agent.get("/api/auth/me");
    expect(me.body.user).toMatchObject({ role: "INSTRUCTOR", email: "invitee@test.local", instructorId: inst.id });

    // Role separation both ways.
    expect((await agent.get("/api/lessons")).status).toBe(403);
    expect((await agent.get("/api/settings")).status).toBe(403);
    expect((await agent.get("/api/portal/lessons")).status).toBe(200);
    expect((await admin.get("/api/portal/lessons")).status).toBe(403);

    const again = await login("invitee@test.local", "my-secret-pass");
    expect((await again.get("/api/auth/me")).status).toBe(200);
  });

  it("invitation links are single-use and older links stop working", async () => {
    const admin = await loginAdmin();
    const inst = await createInstructor(admin);
    const first = new URL((await admin.post(`/api/instructors/${inst.id}/invite`)).body.link).searchParams.get("token")!;
    const second = new URL((await admin.post(`/api/instructors/${inst.id}/invite`)).body.link).searchParams.get("token")!;
    const api = request(getApp());
    expect((await api.get("/api/auth/token").query({ token: first })).body.valid).toBe(false);
    expect((await api.get("/api/auth/token").query({ token: second })).body).toMatchObject({ valid: true, purpose: "INVITE" });
    expect((await api.post("/api/auth/set-password").send({ token: first, password: "long-enough-1", confirmPassword: "long-enough-1" })).status).toBe(400);
    expect((await api.post("/api/auth/set-password").send({ token: second, password: "short", confirmPassword: "short" })).status).toBe(422);
    expect((await api.post("/api/auth/set-password").send({ token: second, password: "long-enough-1", confirmPassword: "different-1" })).status).toBe(422);
    expect((await api.post("/api/auth/set-password").send({ token: second, password: "long-enough-1", confirmPassword: "long-enough-1" })).status).toBe(200);
    expect((await api.post("/api/auth/set-password").send({ token: second, password: "long-enough-1", confirmPassword: "long-enough-1" })).status).toBe(400);
  });

  it("deactivated instructors are signed out and can't sign in", async () => {
    const admin = await loginAdmin();
    const inst = await createInstructor(admin, { email: "leaver@test.local" });
    const agent = await activateInstructor(admin, inst.id, "leaver-pass-1");
    const r = await admin.patch(`/api/instructors/${inst.id}`).send({ fullName: inst.fullName, email: "leaver@test.local", specialization: "Frontend", bio: "", status: "INACTIVE" });
    expect(r.status).toBe(200);
    expect((await agent.get("/api/portal/lessons")).status).toBe(401);
    const l = await request(getApp()).post("/api/auth/login").send({ email: "leaver@test.local", password: "leaver-pass-1" });
    expect(l.status).toBe(403);
  });

  it("forgot password never reveals whether an account exists, and the reset works", async () => {
    const admin = await loginAdmin();
    const inst = await createInstructor(admin, { email: "forgetful@test.local" });
    await activateInstructor(admin, inst.id, "first-password-1");
    const api = request(getApp());
    const unknown = await api.post("/api/auth/forgot-password").send({ email: "ghost@test.local" });
    const known = await api.post("/api/auth/forgot-password").send({ email: "forgetful@test.local" });
    expect(unknown.status).toBe(200);
    expect(known.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    const rows = await db.execute<{ status: string; body_text: string | null; action_url: string | null }>(sql`select status, body_text, action_url from notifications where type = 'PASSWORD_RESET' and recipient_email = 'forgetful@test.local'`);
    expect(rows.rows).toHaveLength(1);
    // The scheduler hasn't run (disabled in tests), so the link is still waiting in action_url.
    const token = new URL(rows.rows[0].action_url!).searchParams.get("token")!;
    expect((await api.post("/api/auth/set-password").send({ token, password: "second-password-2", confirmPassword: "second-password-2" })).status).toBe(200);
    expect((await api.post("/api/auth/login").send({ email: "forgetful@test.local", password: "first-password-1" })).status).toBe(401);
    expect((await api.post("/api/auth/login").send({ email: "forgetful@test.local", password: "second-password-2" })).status).toBe(200);
  });

  it("changing a password keeps this session and ends the others", async () => {
    const admin = await loginAdmin();
    const inst = await createInstructor(admin, { email: "changer@test.local" });
    const a = await activateInstructor(admin, inst.id, "old-password-1");
    const b = await login("changer@test.local", "old-password-1");
    expect((await a.put("/api/auth/password").send({ currentPassword: "nope", newPassword: "new-password-1", confirmPassword: "new-password-1" })).status).toBe(422);
    expect((await a.put("/api/auth/password").send({ currentPassword: "old-password-1", newPassword: "new-password-1", confirmPassword: "new-password-1" })).status).toBe(200);
    expect((await a.get("/api/auth/me")).status).toBe(200);
    expect((await b.get("/api/auth/me")).status).toBe(401);
  });
});
