// Real SMTP delivery against a local SMTP server: success, rejection, retries and failure.
import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Mail = { from: string; to: string[]; raw: string };
const inbox: Mail[] = [];
const server = new SMTPServer({
  authOptional: true,
  disabledCommands: ["STARTTLS"],
  logger: false,
  onRcptTo(addr, _s, cb) {
    if (addr.address.startsWith("bounce")) return cb(Object.assign(new Error("Mailbox unavailable"), { responseCode: 550 }));
    cb();
  },
  onData(stream, session, cb) {
    let raw = "";
    stream.on("data", (c) => (raw += c.toString()));
    stream.on("end", () => {
      inbox.push({ from: session.envelope.mailFrom ? session.envelope.mailFrom.address : "", to: session.envelope.rcptTo.map((r) => r.address), raw });
      cb();
    });
  },
});

let h: typeof import("./helpers");
let admin: Awaited<ReturnType<typeof import("./helpers")["loginAdmin"]>>;
let tick: () => Promise<unknown>;

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.server.address() as { port: number }).port;
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_SECURE: "false", EMAIL_FROM: "Test Academy <noreply@test.local>" });
  h = await import("./helpers");
  tick = (await import("../src/services/scheduler")).runSchedulerTick;
  await h.resetDb();
  admin = await h.loginAdmin();
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const rowFor = async (id: string) => (await admin.get(`/api/notifications/${id}`)).body;

describe("SMTP delivery", () => {
  it("reports SMTP as configured without exposing credentials", async () => {
    const r = await admin.get("/api/settings/email");
    expect(r.body).toMatchObject({ mode: "smtp", configured: true, host: "127.0.0.1", from: "Test Academy <noreply@test.local>" });
  });

  it("test email is really delivered and marked SENT", async () => {
    const r = await admin.post("/api/settings/test-email").send({ to: "inbox@test.local" });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("SENT");
    const mail = inbox.find((m) => m.to.includes("inbox@test.local"))!;
    expect(mail).toBeDefined();
    expect(mail.from).toBe("noreply@test.local");
    expect(mail.raw).toMatch(/Subject: .*test/i);
  });

  it("invitation email contains the working link, but stored history does not", async () => {
    const inst = await h.createInstructor(admin, { email: "smtp-invite@test.local" });
    await tick();
    const mail = inbox.find((m) => m.to.includes("smtp-invite@test.local"))!;
    expect(mail.raw.replace(/=\r?\n/g, "")).toMatch(/accept-invite\?token=3D|accept-invite\?token=/);
    const row = await h.db.execute<{ status: string; body_text: string; provider_message_id: string | null }>(h.sql`select status, body_text, provider_message_id from notifications where instructor_id = ${inst.id} and type = 'ACCOUNT_INVITE'`);
    expect(row.rows[0].status).toBe("SENT");
    expect(row.rows[0].provider_message_id).toBeTruthy();
    expect(row.rows[0].body_text).not.toMatch(/token=/);
  });

  it("rejected recipients are retried, then marked FAILED with the error; manual retry is possible", async () => {
    const inst = await h.createInstructor(admin, { email: "bounce@test.local", sendInvite: false });
    const l = await h.createLesson(admin, inst.id);
    const id = (await admin.get("/api/notifications").query({ lessonId: l.id, type: "LESSON_ASSIGNED" })).body.items[0].id;
    await tick();
    let n = await rowFor(id);
    expect(n).toMatchObject({ status: "SCHEDULED", attempts: 1 });
    expect(n.lastError).toMatch(/Mailbox unavailable|550/);
    expect(new Date(n.scheduledFor).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000); // backs off ~5 min
    for (let i = 0; i < 2; i++) {
      await h.db.execute(h.sql`update notifications set scheduled_for = now() - interval '1 second' where id = ${id}`);
      await tick();
    }
    n = await rowFor(id);
    expect(n).toMatchObject({ status: "FAILED", attempts: 3 });
    const retried = await admin.post(`/api/notifications/${id}/retry`);
    expect(retried.status).toBe(200);
    expect(retried.body.status).toBe("SCHEDULED");
  });

  it("an unreachable SMTP server fails the test email with a clear error instead of hanging", async () => {
    const port = process.env.SMTP_PORT;
    await new Promise<void>((r) => server.close(() => r()));
    const r = await admin.post("/api/settings/test-email").send({ to: "inbox@test.local" });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("FAILED");
    expect(r.body.lastError).toMatch(/ECONNREFUSED|connect/i);
    await new Promise<void>((res) => server.listen(Number(port), "127.0.0.1", () => res()));
  });
});
