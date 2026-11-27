import { beforeAll, describe, expect, it } from "vitest";
import { type Agent, DAY, createInstructor, createLesson, loginAdmin, notificationsFor, resetDb, yerevanLocal } from "./helpers";

let admin: Agent;
beforeAll(async () => {
  await resetDb();
  admin = await loginAdmin();
});

describe("instructors", () => {
  it("creates, reads, updates; email is unique regardless of case", async () => {
    const i = await createInstructor(admin, { fullName: "Narek Hakobyan", email: "narek@test.local", specialization: "Backend", sendInvite: false });
    const got = await admin.get(`/api/instructors/${i.id}`);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ fullName: "Narek Hakobyan", email: "narek@test.local", specialization: "Backend", status: "ACTIVE", account: "NONE", lessons: [], submissions: [] });
    expect(got.body.createdAt).toBeTruthy();

    const dup = await admin.post("/api/instructors").send({ fullName: "Other", email: "NAREK@test.local", specialization: "X", sendInvite: false });
    expect(dup.status).toBe(409);
    expect(dup.body.error.fields.email).toBeDefined();

    const up = await admin.patch(`/api/instructors/${i.id}`).send({ fullName: "Narek H.", email: "narek@test.local", specialization: "Backend & DevOps", bio: "10 years", status: "ACTIVE" });
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ fullName: "Narek H.", bio: "10 years" });
  });

  it("validates input server-side", async () => {
    const r = await admin.post("/api/instructors").send({ fullName: "  ", email: "bad", specialization: "" });
    expect(r.status).toBe(422);
    expect(Object.keys(r.body.error.fields)).toEqual(expect.arrayContaining(["fullName", "email"]));
    expect(r.body.error.fields.specialization).toBeUndefined(); // optional
  });

  it("strips nothing dangerous into HTML: stored as plain text and returned as JSON", async () => {
    const i = await createInstructor(admin, { fullName: "<script>alert(1)</script>", sendInvite: false });
    const r = await admin.get(`/api/instructors/${i.id}`);
    expect(r.headers["content-type"]).toMatch(/application\/json/);
    expect(r.body.fullName).toBe("<script>alert(1)</script>");
  });

  it("searches, filters and paginates", async () => {
    for (let n = 0; n < 6; n++) await createInstructor(admin, { fullName: `Page Person ${n}`, specialization: "Paging", sendInvite: false, status: n % 2 ? "INACTIVE" : "ACTIVE" });
    const p1 = await admin.get("/api/instructors").query({ q: "page person", pageSize: 5, page: 1 });
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({ total: 6, page: 1, pageSize: 5, pageCount: 2 });
    expect(p1.body.items).toHaveLength(5);
    const p2 = await admin.get("/api/instructors").query({ q: "page person", pageSize: 5, page: 2 });
    expect(p2.body.items).toHaveLength(1);
    const inactive = await admin.get("/api/instructors").query({ q: "page person", status: "INACTIVE" });
    expect(inactive.body.total).toBe(3);
    // Junk query values are ignored rather than crashing.
    const junk = await admin.get("/api/instructors").query({ page: "abc", pageSize: "9999", status: "WHAT" });
    expect(junk.status).toBe(200);
  });

  it("search treats % and _ literally", async () => {
    const r = await admin.get("/api/instructors").query({ q: "%" });
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
  });

  it("404 for unknown or malformed ids", async () => {
    expect((await admin.get("/api/instructors/00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await admin.get("/api/instructors/not-a-uuid")).status).toBe(404);
  });

  it("deleting an instructor keeps their lessons and moves scheduled ones to Draft", async () => {
    const i = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, i.id);
    const del = await admin.delete(`/api/instructors/${i.id}`);
    expect(del.status).toBe(200);
    expect(del.body).toMatchObject({ lessonsUnassigned: 1, lessonsMovedToDraft: 1 });
    const lesson = await admin.get(`/api/lessons/${l.id}`);
    expect(lesson.status).toBe(200);
    expect(lesson.body).toMatchObject({ status: "DRAFT", instructor: null });
    const n = await notificationsFor(l.id);
    expect(n.filter((x) => x.status === "SCHEDULED")).toHaveLength(0);
    expect((await admin.get(`/api/instructors/${i.id}`)).status).toBe(404);
  });
});

describe("lessons", () => {
  it("draft without instructor is fine; scheduling requires instructor and deadline", async () => {
    const draft = await createLesson(admin, null, { title: "Draft lesson", topicDeadline: "" });
    expect(draft.submission).toBeNull();
    const bad = await admin.post("/api/lessons").send({ title: "X", startsAt: yerevanLocal(5 * DAY), status: "SCHEDULED" });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(["instructorId", "topicDeadline"]));
  });

  it("rejects a deadline after the lesson starts and bad date strings", async () => {
    const i = await createInstructor(admin, { sendInvite: false });
    const r = await admin.post("/api/lessons").send({ title: "X", instructorId: i.id, startsAt: yerevanLocal(5 * DAY), topicDeadline: yerevanLocal(6 * DAY), status: "SCHEDULED" });
    expect(r.status).toBe(422);
    expect(r.body.error.fields.topicDeadline).toMatch(/before/);
    const d = await admin.post("/api/lessons").send({ title: "X", startsAt: "tomorrow" });
    expect(d.status).toBe(422);
    expect(d.body.error.fields.startsAt).toBeDefined();
  });

  it("refuses to schedule with an inactive instructor", async () => {
    const i = await createInstructor(admin, { sendInvite: false, status: "INACTIVE" });
    const r = await admin.post("/api/lessons").send({ title: "X", instructorId: i.id, startsAt: yerevanLocal(5 * DAY), topicDeadline: yerevanLocal(3 * DAY), status: "SCHEDULED" });
    expect(r.status).toBe(422);
    expect(r.body.error.fields.instructorId).toBeDefined();
  });

  it("stores times in UTC from the academy's local time", async () => {
    const i = await createInstructor(admin, { sendInvite: false });
    const r = await admin.post("/api/lessons").send({ title: "Timed", instructorId: i.id, startsAt: "2031-03-10T18:00", topicDeadline: "2031-03-07T18:00", status: "SCHEDULED" });
    expect(r.status).toBe(201);
    expect(r.body.startsAt).toBe("2031-03-10T14:00:00.000Z");
    expect(r.body.topicDeadline).toBe("2031-03-07T14:00:00.000Z");
  });

  it("scheduling opens a pending submission; full CRUD round-trip", async () => {
    const i = await createInstructor(admin, { sendInvite: false });
    const l = await createLesson(admin, i.id, { title: "CRUD lesson" });
    expect(l.submission).toMatchObject({ status: "PENDING" });
    const up = await admin.patch(`/api/lessons/${l.id}`).send({ title: "CRUD lesson (renamed)", courseName: "Frontend 101", studentGroup: "FE-2", description: "Updated", instructorId: i.id, startsAt: yerevanLocal(12 * DAY), topicDeadline: yerevanLocal(9 * DAY), status: "SCHEDULED" });
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ title: "CRUD lesson (renamed)", studentGroup: "FE-2", description: "Updated" });
    const del = await admin.delete(`/api/lessons/${l.id}`);
    expect(del.status).toBe(204);
    expect((await admin.get(`/api/lessons/${l.id}`)).status).toBe(404);
    expect((await admin.delete(`/api/lessons/${l.id}`)).status).toBe(404);
    expect((await admin.get(`/api/submissions/${l.submission!.id}`)).status).toBe(404);
  });

  it("filters by status, instructor, date range and search; paginates", async () => {
    const i = await createInstructor(admin, { fullName: "Filter Teacher", sendInvite: false });
    await createLesson(admin, i.id, { title: "Filter A", startsAt: "2032-05-01T10:00", topicDeadline: "2032-04-28T10:00" });
    await createLesson(admin, i.id, { title: "Filter B", startsAt: "2032-05-20T10:00", topicDeadline: "2032-05-17T10:00" });
    await createLesson(admin, null, { title: "Filter C", startsAt: "2032-05-02T10:00", topicDeadline: "", status: "DRAFT" });
    const byInst = await admin.get("/api/lessons").query({ instructorId: i.id });
    expect(byInst.body.total).toBe(2);
    const drafts = await admin.get("/api/lessons").query({ q: "filter", status: "DRAFT" });
    expect(drafts.body.items.map((x: { title: string }) => x.title)).toEqual(["Filter C"]);
    const range = await admin.get("/api/lessons").query({ q: "filter", from: "2032-05-01", to: "2032-05-02" });
    expect(range.body.items.map((x: { title: string }) => x.title).sort()).toEqual(["Filter A", "Filter C"]);
    const page = await admin.get("/api/lessons").query({ q: "filter", pageSize: 5 });
    expect(page.body).toMatchObject({ total: 3, pageCount: 1 });
  });

  it("dashboard reflects the data", async () => {
    const r = await admin.get("/api/dashboard");
    expect(r.status).toBe(200);
    expect(r.body.totals).toEqual(expect.objectContaining({ lessons: expect.any(Number), upcoming: expect.any(Number), instructors: expect.any(Number), topicsReceived: 0, pending: expect.any(Number), overdue: 0 }));
    expect(r.body.totals.lessons).toBeGreaterThan(3);
    expect(Array.isArray(r.body.upcomingLessons)).toBe(true);
    expect(r.body.activity.length).toBeGreaterThan(0);
    expect(r.body.email.mode).toBe("dev");
  });
});

describe("settings", () => {
  it("reads and validates settings; never exposes SMTP secrets", async () => {
    const s = await admin.get("/api/settings");
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ academyName: "Test Academy", firstReminderDays: 3, deadlineReminderHours: 24 });
    const bad = await admin.patch("/api/settings").send({ ...s.body, firstReminderDays: 0, deadlineReminderHours: 500, timeZone: "Mars/Olympus" });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(["firstReminderDays", "deadlineReminderHours", "timeZone"]));
    const email = await admin.get("/api/settings/email");
    expect(email.body).toMatchObject({ mode: "dev", configured: false });
    expect(JSON.stringify(email.body)).not.toMatch(/pass/i);
  });

  it("saves settings and they show up in the public config", async () => {
    const s = (await admin.get("/api/settings")).body;
    const r = await admin.patch("/api/settings").send({ ...s, academyName: "Renamed Academy", dateFormat: "YMD", timeFormat: "12h" });
    expect(r.status).toBe(200);
    expect((await admin.get("/api/auth/me")).body.config).toMatchObject({ academyName: "Renamed Academy", dateFormat: "YMD", timeFormat: "12h" });
    await admin.patch("/api/settings").send(s);
  });
});
