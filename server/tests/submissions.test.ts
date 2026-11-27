import { beforeAll, describe, expect, it } from "vitest";
import { runSchedulerTick } from "../src/services/scheduler";
import { type Agent, activateInstructor, content, createInstructor, createLesson, db, loginAdmin, notificationsFor, resetDb, sql } from "./helpers";

let admin: Agent;
beforeAll(async () => {
  await resetDb();
  admin = await loginAdmin();
});

async function setup() {
  const inst = await createInstructor(admin);
  const teacher = await activateInstructor(admin, inst.id);
  const lesson = await createLesson(admin, inst.id);
  return { inst, teacher, lesson, subId: lesson.submission!.id };
}

describe("topic submission workflow", () => {
  it("instructor submits → admin approves; reminders stop; history is kept", async () => {
    const { teacher, lesson, subId } = await setup();
    const list = await teacher.get("/api/portal/lessons");
    expect(list.status).toBe(200);
    expect(list.body.map((l: { id: string }) => l.id)).toContain(lesson.id);

    const before = await notificationsFor(lesson.id);
    expect(before.filter((n) => n.status === "SCHEDULED").map((n) => n.type).sort()).toEqual(["DEADLINE_REMINDER", "FIRST_REMINDER", "LESSON_ASSIGNED", "OVERDUE_NOTICE"]);

    const sub = await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content());
    expect(sub.status).toBe(200);
    expect(sub.body.submission).toMatchObject({ status: "SUBMITTED", version: 1, title: "Hooks in depth" });
    expect(sub.body.submission.topics).toHaveLength(2);
    expect(sub.body.submission.topics[0].subtopics).toEqual([{ title: "Lazy init", details: "" }]);
    expect(sub.body.submission.links).toEqual([{ label: "Docs", url: "https://react.dev" }]);

    const after = await notificationsFor(lesson.id);
    for (const t of ["FIRST_REMINDER", "DEADLINE_REMINDER", "OVERDUE_NOTICE"]) expect(after.find((n) => n.type === t)?.status, t).toBe("CANCELLED");

    const ap = await admin.post(`/api/submissions/${subId}/approve`).send({ comment: "Great outline" });
    expect(ap.status).toBe(200);
    expect(ap.body).toMatchObject({ status: "APPROVED", reviewComment: "Great outline" });
    expect(ap.body.events.map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["CREATED", "SUBMITTED", "APPROVED"]));
    const approvedMail = await db.execute<{ n: number }>(sql`select count(*)::int as n from notifications where submission_id = ${subId} and type = 'TOPIC_APPROVED'`);
    expect(approvedMail.rows[0].n).toBe(1);

    // Approved topics are locked for the instructor.
    const locked = await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content({ title: "Change" }));
    expect(locked.status).toBe(409);
    const detail = await teacher.get(`/api/portal/lessons/${lesson.id}`);
    expect(detail.body.canEdit).toBe(false);
  });

  it("revision needs a comment; resubmission bumps the version and snapshots both versions", async () => {
    const { teacher, lesson, subId } = await setup();
    await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content());
    const noComment = await admin.post(`/api/submissions/${subId}/request-revision`).send({ comment: "  " });
    expect(noComment.status).toBe(422);
    expect(noComment.body.error.fields.comment).toBeDefined();

    const rev = await admin.post(`/api/submissions/${subId}/request-revision`).send({ comment: "Add a section on useMemo" });
    expect(rev.status).toBe(200);
    expect(rev.body.status).toBe("REVISION_REQUESTED");
    // Reminders come back while a revision is pending (deadline still ahead).
    const n = await notificationsFor(lesson.id);
    expect(n.find((x) => x.type === "DEADLINE_REMINDER")?.status).toBe("SCHEDULED");
    expect(n.filter((x) => x.type === "DEADLINE_REMINDER")).toHaveLength(1); // revived, not duplicated

    const portal = await teacher.get(`/api/portal/lessons/${lesson.id}`);
    expect(portal.body).toMatchObject({ canEdit: true, submission: { status: "REVISION_REQUESTED", reviewComment: "Add a section on useMemo" } });

    const v2 = await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content({ title: "Hooks in depth v2" }));
    expect(v2.body.submission).toMatchObject({ status: "SUBMITTED", version: 2, title: "Hooks in depth v2" });
    const full = await admin.get(`/api/submissions/${subId}`);
    const snaps = full.body.events.filter((e: { snapshot: unknown }) => e.snapshot).sort((a: { version: number }, b: { version: number }) => a.version - b.version);
    expect(snaps.map((e: { version: number; snapshot: { title: string } }) => [e.version, e.snapshot.title])).toEqual([[1, "Hooks in depth"], [2, "Hooks in depth v2"]]);
    expect(full.body.events.map((e: { type: string }) => e.type)).toContain("RESUBMITTED");
  });

  it("can only approve a submitted topic", async () => {
    const { subId } = await setup();
    const r = await admin.post(`/api/submissions/${subId}/approve`).send({});
    expect(r.status).toBe(409);
  });

  it("validates submitted content", async () => {
    const { teacher, lesson } = await setup();
    const r = await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content({ title: "", description: "", links: [{ label: "x", url: "javascript:alert(1)" }], topics: [{ title: "", details: "", subtopics: [] }] }));
    expect(r.status).toBe(422);
    expect(Object.keys(r.body.error.fields)).toEqual(expect.arrayContaining(["title", "description", "links.0.url", "topics.0.title"]));
  });

  it("instructors can't see or submit for someone else's lesson", async () => {
    const a = await setup();
    const b = await setup();
    expect((await a.teacher.get(`/api/portal/lessons/${b.lesson.id}`)).status).toBe(404);
    expect((await a.teacher.put(`/api/portal/lessons/${b.lesson.id}/submission`).send(content())).status).toBe(404);
    const list = await a.teacher.get("/api/portal/lessons");
    expect(list.body.map((l: { id: string }) => l.id)).not.toContain(b.lesson.id);
    // Draft lessons are invisible to instructors.
    const draft = await createLesson(admin, a.inst.id, { status: "DRAFT" });
    expect((await a.teacher.get(`/api/portal/lessons/${draft.id}`)).status).toBe(404);
  });

  it("the scheduler marks missed deadlines overdue; late submissions still work", async () => {
    const { teacher, lesson, subId } = await setup();
    await db.execute(sql`update lessons set topic_deadline = now() - interval '1 hour' where id = ${lesson.id}`);
    const tick = await runSchedulerTick();
    expect(tick.overdue).toBeGreaterThanOrEqual(1);
    const s = await admin.get(`/api/submissions/${subId}`);
    expect(s.body.status).toBe("OVERDUE");
    expect(s.body.events.map((e: { type: string }) => e.type)).toContain("MARKED_OVERDUE");
    const counts = await admin.get("/api/submissions/counts");
    expect(counts.body.OVERDUE).toBeGreaterThanOrEqual(1);
    const late = await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content());
    expect(late.status).toBe(200);
    expect(late.body.submission.status).toBe("SUBMITTED");
  });

  it("admin can record a topic on the instructor's behalf, edit it, and delete & reset", async () => {
    const { lesson, subId, teacher } = await setup();
    const rec = await admin.post("/api/submissions").send({ lessonId: lesson.id, ...content({ title: "Sent by email" }) });
    expect(rec.status).toBe(201);
    expect(rec.body).toMatchObject({ id: subId, status: "SUBMITTED", title: "Sent by email" });
    const ed = await admin.patch(`/api/submissions/${subId}`).send(content({ title: "Fixed typo" }));
    expect(ed.status).toBe(200);
    expect(ed.body.title).toBe("Fixed typo");
    // Admin edits are hidden from the instructor's history.
    const portal = await teacher.get(`/api/portal/lessons/${lesson.id}`);
    expect(portal.body.submission.events.map((e: { type: string }) => e.type)).not.toContain("EDITED_BY_ADMIN");

    expect((await admin.delete(`/api/submissions/${subId}`)).status).toBe(204);
    const l = await admin.get(`/api/lessons/${lesson.id}`);
    expect(l.body.submission.status).toBe("PENDING");
    expect(l.body.submission.id).not.toBe(subId);
    const reminders = (await notificationsFor(lesson.id)).filter((n) => n.status === "SCHEDULED" && n.type !== "LESSON_ASSIGNED");
    expect(reminders.map((n) => n.type).sort()).toEqual(["DEADLINE_REMINDER", "FIRST_REMINDER", "OVERDUE_NOTICE"]);
  });

  it("can't record a submission for a draft lesson", async () => {
    const i = await createInstructor(admin, { sendInvite: false });
    const draft = await createLesson(admin, i.id, { status: "DRAFT" });
    const r = await admin.post("/api/submissions").send({ lessonId: draft.id, ...content() });
    expect(r.status).toBe(409);
  });

  it("list filters by status, lesson and instructor, with pagination", async () => {
    const { inst, lesson } = await setup();
    const byInst = await admin.get("/api/submissions").query({ instructorId: inst.id });
    expect(byInst.body.total).toBe(1);
    expect(byInst.body.items[0].lesson.id).toBe(lesson.id);
    const pending = await admin.get("/api/submissions").query({ status: "PENDING", lessonId: lesson.id });
    expect(pending.body.total).toBe(1);
    const page = await admin.get("/api/submissions").query({ pageSize: 5 });
    expect(page.body.items.length).toBeLessThanOrEqual(5);
    expect(page.body.total).toBeGreaterThan(5);
  });

  it("reassigning a lesson resets its submission and moves reminders to the new instructor", async () => {
    const { lesson, teacher } = await setup();
    await teacher.put(`/api/portal/lessons/${lesson.id}/submission`).send(content());
    const other = await createInstructor(admin, { sendInvite: false, email: "replacement@test.local" });
    const cur = (await admin.get(`/api/lessons/${lesson.id}`)).body;
    const r = await admin.patch(`/api/lessons/${lesson.id}`).send({ title: cur.title, courseName: cur.courseName, studentGroup: cur.studentGroup, description: "", instructorId: other.id, startsAt: "2033-01-10T10:00", topicDeadline: "2033-01-07T10:00", status: "SCHEDULED" });
    expect(r.status).toBe(200);
    expect(r.body.submission.status).toBe("PENDING");
    const n = await notificationsFor(lesson.id);
    const active = n.filter((x) => x.status === "SCHEDULED");
    expect(active.every((x) => x.recipient_email === "replacement@test.local")).toBe(true);
    expect(active.map((x) => x.type).sort()).toEqual(["DEADLINE_REMINDER", "FIRST_REMINDER", "LESSON_ASSIGNED", "OVERDUE_NOTICE"]);
    expect((await teacher.get(`/api/portal/lessons/${lesson.id}`)).status).toBe(404);
  });
});

