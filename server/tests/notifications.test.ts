import { beforeAll, describe, expect, it } from "vitest";
import { utcToZonedLocal } from "@shared/time";
import { runSchedulerTick } from "../src/services/scheduler";
import { type Agent, DAY, HOUR, activateInstructor, content, createInstructor, createLesson, db, loginAdmin, notificationsFor, resetDb, sql, yerevanLocal } from "./helpers";

let admin: Agent;
beforeAll(async () => {
  await resetDb();
  admin = await loginAdmin();
});

const byType = async (lessonId: string, type: string) => (await notificationsFor(lessonId)).filter((n) => n.type === type);
const makeDue = (lessonId: string, type: string) => db.execute(sql`update notifications set scheduled_for = now() - interval '1 minute' where lesson_id = ${lessonId} and type = ${type} and status = 'SCHEDULED'`);

describe("automatic notifications", () => {
  it("plans assignment + reminders at the configured times (no duplicates on re-save)", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id, { startsAt: "2031-06-10T18:00", topicDeadline: "2031-06-07T18:00" });
    const n = await notificationsFor(l.id);
    const at = (t: string) => n.find((x) => x.type === t)!.scheduled_for.toISOString();
    // Deadline 2031-06-07 18:00 Yerevan = 14:00Z. Defaults: 3 days and 24 hours before.
    expect(at("FIRST_REMINDER")).toBe("2031-06-04T14:00:00.000Z");
    expect(at("DEADLINE_REMINDER")).toBe("2031-06-06T14:00:00.000Z");
    expect(at("OVERDUE_NOTICE")).toBe("2031-06-07T14:00:00.000Z");
    expect(n.filter((x) => x.type === "LESSON_ASSIGNED")).toHaveLength(1);

    // Saving the same lesson again changes nothing.
    const cur = (await admin.get(`/api/lessons/${l.id}`)).body;
    await admin.patch(`/api/lessons/${l.id}`).send({ title: cur.title, courseName: cur.courseName, studentGroup: cur.studentGroup, description: "", instructorId: inst.id, startsAt: "2031-06-10T18:00", topicDeadline: "2031-06-07T18:00", status: "SCHEDULED" });
    const again = await notificationsFor(l.id);
    expect(again).toHaveLength(n.length);

    // Moving the deadline moves the reminders (old ones cancelled, new ones planned).
    await admin.patch(`/api/lessons/${l.id}`).send({ title: cur.title, courseName: cur.courseName, studentGroup: cur.studentGroup, description: "", instructorId: inst.id, startsAt: "2031-06-10T18:00", topicDeadline: "2031-06-08T18:00", status: "SCHEDULED" });
    const moved = await byType(l.id, "FIRST_REMINDER");
    expect(moved.filter((x) => x.status === "SCHEDULED").map((x) => x.scheduled_for.toISOString())).toEqual(["2031-06-05T14:00:00.000Z"]);
    expect((await byType(l.id, "LESSON_ASSIGNED"))).toHaveLength(1);
  });

  it("changing reminder settings reschedules every waiting reminder", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id, { startsAt: "2031-07-10T18:00", topicDeadline: "2031-07-07T18:00" });
    const s = (await admin.get("/api/settings")).body;
    expect((await admin.patch("/api/settings").send({ ...s, firstReminderDays: 5, deadlineReminderHours: 6, sendOverdueNotice: false })).status).toBe(200);
    const n = (await notificationsFor(l.id)).filter((x) => x.status === "SCHEDULED");
    expect(n.find((x) => x.type === "FIRST_REMINDER")!.scheduled_for.toISOString()).toBe("2031-07-02T14:00:00.000Z");
    expect(n.find((x) => x.type === "DEADLINE_REMINDER")!.scheduled_for.toISOString()).toBe("2031-07-07T08:00:00.000Z");
    expect(n.find((x) => x.type === "OVERDUE_NOTICE")).toBeUndefined();
    await admin.patch("/api/settings").send(s);
    const back = (await notificationsFor(l.id)).filter((x) => x.status === "SCHEDULED");
    expect(back.map((x) => x.type).sort()).toEqual(["DEADLINE_REMINDER", "FIRST_REMINDER", "LESSON_ASSIGNED", "OVERDUE_NOTICE"]);
  });

  it("skips reminders whose time has already passed", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    // Deadline in 12 hours: the 3-day and 24-hour reminders are already in the past.
    const l = await createLesson(admin, inst.id, { startsAt: yerevanLocal(2 * DAY), topicDeadline: yerevanLocal(12 * HOUR) });
    const types = (await notificationsFor(l.id)).map((x) => x.type).sort();
    expect(types).toEqual(["LESSON_ASSIGNED", "OVERDUE_NOTICE"]);
  });

  it("the scheduler delivers due emails once; dev mode records LOGGED, never SENT", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id);
    await runSchedulerTick();
    const assigned = await byType(l.id, "LESSON_ASSIGNED");
    expect(assigned[0].status).toBe("LOGGED");
    await makeDue(l.id, "FIRST_REMINDER");
    await Promise.all([runSchedulerTick(), runSchedulerTick()]);
    await runSchedulerTick();
    const first = await byType(l.id, "FIRST_REMINDER");
    expect(first).toHaveLength(1);
    expect(first[0].status).toBe("LOGGED");
    const sent = await db.execute<{ n: number }>(sql`select count(*)::int as n from notifications where status = 'SENT'`);
    expect(sent.rows[0].n).toBe(0);
  });

  it("re-checks at send time: a reminder for an already-submitted topic is cancelled, not sent", async () => {
    const inst = await createInstructor(admin);
    const teacher = await activateInstructor(admin, inst.id);
    const l = await createLesson(admin, inst.id);
    // Simulate a race: the topic is submitted but the reminder row is still waiting.
    await teacher.put(`/api/portal/lessons/${l.id}/submission`).send(content());
    await db.execute(sql`update notifications set status = 'SCHEDULED', cancel_reason = null, scheduled_for = now() - interval '1 minute' where lesson_id = ${l.id} and type = 'FIRST_REMINDER'`);
    await runSchedulerTick();
    const [r] = await byType(l.id, "FIRST_REMINDER");
    expect(r.status).toBe("CANCELLED");
    expect(r.cancel_reason).toMatch(/submitted/i);
  });

  it("never sends for a cancelled or completed lesson", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id);
    const cur = (await admin.get(`/api/lessons/${l.id}`)).body;
    await admin.patch(`/api/lessons/${l.id}`).send({ title: cur.title, courseName: cur.courseName, studentGroup: cur.studentGroup, description: "", instructorId: inst.id, startsAt: "2031-08-10T10:00", topicDeadline: "2031-08-07T10:00", status: "CANCELLED" });
    const n = await notificationsFor(l.id);
    expect(n.filter((x) => x.status === "SCHEDULED")).toHaveLength(0);
    expect(n.filter((x) => x.type !== "LESSON_ASSIGNED").every((x) => x.cancel_reason?.includes("cancelled"))).toBe(true);
  });

  it("ignores review emails when that setting is off", async () => {
    const s = (await admin.get("/api/settings")).body;
    await admin.patch("/api/settings").send({ ...s, notifyOnReview: false });
    const inst = await createInstructor(admin);
    const teacher = await activateInstructor(admin, inst.id);
    const l = await createLesson(admin, inst.id);
    await teacher.put(`/api/portal/lessons/${l.id}/submission`).send(content());
    await admin.post(`/api/submissions/${l.submission!.id}/approve`).send({});
    const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from notifications where submission_id = ${l.submission!.id} and type = 'TOPIC_APPROVED'`);
    expect(r.rows[0].n).toBe(0);
    await admin.patch("/api/settings").send(s);
  });
});

describe("admin notification management", () => {
  it("lists scheduled vs history with counts and filters", async () => {
    const r = await admin.get("/api/notifications").query({ view: "scheduled", pageSize: 5 });
    expect(r.status).toBe(200);
    expect(r.body.items.every((n: { status: string }) => ["SCHEDULED", "SENDING"].includes(n.status))).toBe(true);
    expect(r.body.counts.SCHEDULED).toBeGreaterThan(0);
    const h = await admin.get("/api/notifications").query({ view: "history" });
    expect(h.body.items.every((n: { status: string }) => !["SCHEDULED", "SENDING"].includes(n.status))).toBe(true);
    const t = await admin.get("/api/notifications").query({ view: "all", type: "OVERDUE_NOTICE" });
    expect(t.body.items.every((n: { type: string }) => n.type === "OVERDUE_NOTICE")).toBe(true);
  });

  it("previews an email with the real template", async () => {
    const inst = await createInstructor(admin, { sendInvite: false, fullName: "Preview Person" });
    const l = await createLesson(admin, inst.id, { title: "Preview Lesson" });
    const [first] = await byType(l.id, "FIRST_REMINDER");
    const list = await admin.get("/api/notifications").query({ lessonId: l.id, type: "FIRST_REMINDER" });
    const id = list.body.items[0].id;
    const p = await admin.get(`/api/notifications/${id}`);
    expect(p.status).toBe(200);
    expect(p.body.preview.subject).toMatch(/Preview Lesson/);
    expect(p.body.preview.text).toMatch(/Preview Person|Hi/);
    expect(first.status).toBe("SCHEDULED");
  });

  it("reschedule pins the time; syncs don't move it back; past or after-lesson times are rejected", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id, { startsAt: "2031-09-10T18:00", topicDeadline: "2031-09-07T18:00" });
    const id = (await admin.get("/api/notifications").query({ lessonId: l.id, type: "FIRST_REMINDER" })).body.items[0].id;
    expect((await admin.patch(`/api/notifications/${id}`).send({ scheduledFor: "2020-01-01T10:00" })).status).toBe(422);
    expect((await admin.patch(`/api/notifications/${id}`).send({ scheduledFor: "2031-09-11T10:00" })).status).toBe(422);
    expect((await admin.patch(`/api/notifications/${id}`).send({ subject: "Hacked" })).status).toBe(422);
    const ok = await admin.patch(`/api/notifications/${id}`).send({ scheduledFor: "2031-09-05T09:30" });
    expect(ok.status).toBe(200);
    expect(ok.body.scheduledFor).toBe("2031-09-05T05:30:00.000Z");
    const s = (await admin.get("/api/settings")).body;
    await admin.patch("/api/settings").send({ ...s, firstReminderDays: 4 });
    const after = (await byType(l.id, "FIRST_REMINDER")).filter((x) => x.status === "SCHEDULED");
    expect(after.map((x) => [x.scheduled_for.toISOString(), x.pinned])).toEqual([["2031-09-05T05:30:00.000Z", true]]);
    await admin.patch("/api/settings").send(s);
  });

  it("cancel → stays cancelled; delete only from history; retry only failed", async () => {
    const inst = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, inst.id);
    const id = (await admin.get("/api/notifications").query({ lessonId: l.id, type: "DEADLINE_REMINDER" })).body.items[0].id;
    expect((await admin.delete(`/api/notifications/${id}`)).status).toBe(409);
    expect((await admin.post(`/api/notifications/${id}/retry`)).status).toBe(409);
    const c = await admin.post(`/api/notifications/${id}/cancel`);
    expect(c.status).toBe(200);
    expect(c.body.status).toBe("CANCELLED");
    expect((await admin.post(`/api/notifications/${id}/cancel`)).status).toBe(409);
    // A manual cancel is not revived by a later sync (re-saving the lesson unchanged).
    const cur = (await admin.get(`/api/lessons/${l.id}`)).body;
    const resave = await admin.patch(`/api/lessons/${l.id}`).send({ title: cur.title + "!", courseName: cur.courseName, studentGroup: cur.studentGroup, description: "", instructorId: inst.id, startsAt: utcToZonedLocal(cur.startsAt, "Asia/Yerevan"), topicDeadline: utcToZonedLocal(cur.topicDeadline, "Asia/Yerevan"), status: "SCHEDULED" });
    expect(resave.status).toBe(200);
    const still = await byType(l.id, "DEADLINE_REMINDER");
    expect(still.map((x) => x.status)).toEqual(["CANCELLED"]);
    expect((await admin.delete(`/api/notifications/${id}`)).status).toBe(204);
    expect((await admin.get(`/api/notifications/${id}`)).status).toBe(404);
  });

  it("custom messages: create, edit, send", async () => {
    const inst = await createInstructor(admin, { sendInvite: false, email: "custom@test.local" });
    const bad = await admin.post("/api/notifications").send({ instructorId: inst.id, scheduledFor: "nope", subject: "", message: "" });
    expect(bad.status).toBe(422);
    const r = await admin.post("/api/notifications").send({ instructorId: inst.id, lessonId: null, scheduledFor: yerevanLocal(2 * HOUR), subject: "Room change", message: "We moved to room 204." });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ type: "CUSTOM", status: "SCHEDULED", recipientEmail: "custom@test.local", subject: "Room change" });
    const e = await admin.patch(`/api/notifications/${r.body.id}`).send({ subject: "Room change (updated)", message: "Room 205 now." });
    expect(e.body.subject).toBe("Room change (updated)");
    await db.execute(sql`update notifications set scheduled_for = now() - interval '1 minute' where id = ${r.body.id}`);
    await runSchedulerTick();
    const done = await admin.get(`/api/notifications/${r.body.id}`);
    expect(done.body.status).toBe("LOGGED");
    expect(done.body.preview.text).toContain("Room 205 now.");
  });

  it("test email in dev mode is LOGGED and says so", async () => {
    const r = await admin.post("/api/settings/test-email").send({ to: "check@test.local" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ type: "TEST", status: "LOGGED", recipientEmail: "check@test.local" });
    expect((await admin.post("/api/settings/test-email").send({ to: "nope" })).status).toBe(422);
  });

  it("account links are never stored in readable history", async () => {
    const inst = await createInstructor(admin, { email: "redact@test.local" });
    await runSchedulerTick();
    const r = await db.execute<{ status: string; body_text: string; action_url: string | null }>(sql`select status, body_text, action_url from notifications where instructor_id = ${inst.id} and type = 'ACCOUNT_INVITE'`);
    expect(r.rows[0].status).toBe("LOGGED");
    expect(r.rows[0].action_url).toBeNull();
    expect(r.rows[0].body_text).not.toMatch(/token=/);
  });
});
