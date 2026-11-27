import { beforeAll, describe, expect, it } from "vitest";
import { ACADEMY_24, seedAcademy24 } from "../src/db/seed";
import { type Agent, DAY, createInstructor, db, loginAdmin, notificationsFor, resetDb, sql, yerevanLocal } from "./helpers";

let admin: Agent;
let groupId: string;
const lessonIds: Record<string, string> = {};

beforeAll(async () => {
  await resetDb(); // runs migrations + the start-up seed on an empty database
  admin = await loginAdmin();
});

describe("Academy 2.4 seed", () => {
  it("creates exactly the group and its five confirmed lessons — nothing invented", async () => {
    const groups = await admin.get("/api/groups");
    expect(groups.status).toBe(200);
    expect(groups.body.map((g: { name: string }) => g.name)).toEqual(["Academy 2.4"]);
    groupId = groups.body[0].id;
    expect(groups.body[0]).toMatchObject({ lessonCount: 5, assignedCount: 0, description: null });

    const g = await admin.get(`/api/groups/${groupId}`);
    expect(g.body.lessons.map((l: { title: string }) => l.title)).toEqual([...ACADEMY_24.lessons]);
    for (const l of g.body.lessons) {
      lessonIds[l.title] = l.id;
      expect(l).toMatchObject({ status: "DRAFT", startsAt: null, topicDeadline: null, instructor: null, courseName: null, studentGroup: null, submission: null, group: { id: groupId, name: "Academy 2.4" } });
    }
    // No instructors, accounts other than the configured admin, or emails were created.
    const counts = await db.execute<{ i: number; u: number; n: number }>(sql`select (select count(*)::int from instructors) i, (select count(*)::int from users) u, (select count(*)::int from notifications) n`);
    expect(counts.rows[0]).toEqual({ i: 0, u: 1, n: 0 });
  });

  it("is idempotent: running it again (normal or forced) never duplicates", async () => {
    expect(await seedAcademy24()).toMatchObject({ applied: false });
    expect(await seedAcademy24({ force: true })).toMatchObject({ applied: true, groupCreated: false, lessonsCreated: 0 });
    await Promise.all([seedAcademy24({ force: true }), seedAcademy24({ force: true })]);
    const r = await db.execute<{ g: number; l: number }>(sql`select (select count(*)::int from groups) g, (select count(*)::int from lessons) l`);
    expect(r.rows[0]).toEqual({ g: 1, l: 5 });
  });

  it("respects deletions on restart, and the forced seed restores missing lessons", async () => {
    const extra = await admin.post("/api/lessons").send({ title: "temp-lesson", groupId, status: "DRAFT" });
    expect(extra.status).toBe(201);
    expect((await admin.delete(`/api/lessons/${lessonIds["_cpp"]}`)).status).toBe(204);
    await seedAcademy24(); // what a normal restart does
    expect((await admin.get(`/api/groups/${groupId}`)).body.lessons.map((l: { title: string }) => l.title)).not.toContain("_cpp");
    expect(await seedAcademy24({ force: true })).toMatchObject({ lessonsCreated: 1 });
    const g = await admin.get(`/api/groups/${groupId}`);
    expect(g.body.lessons.map((l: { title: string }) => l.title).filter((t: string) => t !== "temp-lesson")).toEqual([...ACADEMY_24.lessons]);
    for (const l of g.body.lessons) lessonIds[l.title] = l.id;
    await admin.delete(`/api/lessons/${extra.body.id}`);
  });
});

describe("instructor management (name + email only)", () => {
  it("adds an instructor with just a full name and email", async () => {
    const r = await admin.post("/api/instructors").send({ fullName: "Test Person", email: "Test.Person@Example.test", sendInvite: false });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ fullName: "Test Person", email: "test.person@example.test", specialization: null });
    const opts = await admin.get("/api/instructors/options");
    expect(opts.body.map((i: { id: string }) => i.id)).toContain(r.body.id);
    expect((await admin.post("/api/instructors").send({ fullName: "X", email: "not-an-email" })).status).toBe(422);
    expect((await admin.post("/api/instructors").send({ fullName: "", email: "a@b.test" })).status).toBe(422);
    const found = await admin.get("/api/instructors").query({ q: "example.test" });
    expect(found.body.total).toBe(1);
    await admin.delete(`/api/instructors/${r.body.id}`);
  });
});

describe("assigning instructors to lessons", () => {
  it("assigns, persists, changes and removes — drafts send no email", async () => {
    const a = await createInstructor(admin, { fullName: "First Teacher", email: "first@example.test", sendInvite: false, specialization: "" });
    const b = await createInstructor(admin, { fullName: "Second Teacher", email: "second@example.test", sendInvite: false, specialization: "" });
    const id = lessonIds["_ai"];
    const r1 = await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: a.id });
    expect(r1.status).toBe(200);
    expect(r1.body.instructor).toMatchObject({ id: a.id, fullName: "First Teacher" });
    // Persisted: a fresh read (as after a page refresh) returns the same assignment.
    expect((await admin.get(`/api/lessons/${id}`)).body.instructor.id).toBe(a.id);
    expect((await admin.get(`/api/groups/${groupId}`)).body.assignedCount).toBe(1);
    expect(await notificationsFor(id)).toHaveLength(0);

    // One instructor can teach several lessons.
    expect((await admin.put(`/api/lessons/${lessonIds["devops-2-4"]}/instructor`).send({ instructorId: a.id })).status).toBe(200);
    expect((await admin.get("/api/lessons").query({ instructorId: a.id, when: "all" })).body.total).toBe(2);

    const r2 = await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: b.id });
    expect(r2.body.instructor.id).toBe(b.id);
    const r3 = await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: null });
    expect(r3.status).toBe(200);
    expect(r3.body.instructor).toBeNull();
    expect((await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: "" })).status).toBe(200);
  });

  it("validates the instructor and protects scheduled lessons", async () => {
    const id = lessonIds["_cpp"];
    expect((await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: "00000000-0000-4000-8000-000000000000" })).status).toBe(422);
    expect((await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: "nope" })).status).toBe(422);
    const off = await createInstructor(admin, { fullName: "Inactive Teacher", email: "inactive@example.test", sendInvite: false, status: "INACTIVE" });
    expect((await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: off.id })).status).toBe(422);
    expect((await admin.put(`/api/lessons/00000000-0000-4000-8000-000000000000/instructor`).send({ instructorId: null })).status).toBe(404);

    // Scheduling a seeded lesson needs a real date, deadline and instructor entered by the admin.
    const act = await createInstructor(admin, { fullName: "Active Teacher", email: "active@example.test", sendInvite: false });
    const bad = await admin.patch(`/api/lessons/${id}`).send({ title: "_cpp", groupId, instructorId: act.id, status: "SCHEDULED" });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(["startsAt", "topicDeadline"]));
    const ok = await admin.patch(`/api/lessons/${id}`).send({ title: "_cpp", groupId, instructorId: act.id, startsAt: yerevanLocal(10 * DAY), topicDeadline: yerevanLocal(7 * DAY), status: "SCHEDULED" });
    expect(ok.status).toBe(200);
    expect(ok.body.group.id).toBe(groupId);
    const rm = await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: null });
    expect(rm.status).toBe(409);
    // Reassigning a scheduled lesson moves its reminders to the new instructor.
    const other = await createInstructor(admin, { fullName: "Other Teacher", email: "other@example.test", sendInvite: false });
    expect((await admin.put(`/api/lessons/${id}/instructor`).send({ instructorId: other.id })).status).toBe(200);
    const active = (await notificationsFor(id)).filter((n) => n.status === "SCHEDULED");
    expect(active.length).toBeGreaterThan(0);
    expect(active.every((n) => n.recipient_email === "other@example.test")).toBe(true);
  });

  it("deleting an instructor leaves their lessons unassigned", async () => {
    const t = await createInstructor(admin, { fullName: "Leaving Teacher", email: "leaving@example.test", sendInvite: false });
    await admin.put(`/api/lessons/${lessonIds["js-backend-2-4"]}/instructor`).send({ instructorId: t.id });
    expect((await admin.delete(`/api/instructors/${t.id}`)).status).toBe(200);
    expect((await admin.get(`/api/lessons/${lessonIds["js-backend-2-4"]}`)).body.instructor).toBeNull();
  });
});

describe("groups API and lessons in groups", () => {
  it("creates, renames and deletes groups; names are unique", async () => {
    const c = await admin.post("/api/groups").send({ name: "Group X", description: "" });
    expect(c.status).toBe(201);
    expect((await admin.post("/api/groups").send({ name: "group x" })).status).toBe(409);
    expect((await admin.post("/api/groups").send({ name: "  " })).status).toBe(422);
    expect((await admin.patch(`/api/groups/${c.body.id}`).send({ name: "Academy 2.4" })).status).toBe(409);
    const l = await admin.post("/api/lessons").send({ title: "x-lesson", groupId: c.body.id });
    expect(l.status).toBe(201);
    expect((await admin.post("/api/lessons").send({ title: "X-LESSON", groupId: c.body.id })).status).toBe(409);
    const d = await admin.delete(`/api/groups/${c.body.id}`);
    expect(d.body).toEqual({ lessonsUngrouped: 1 });
    expect((await admin.get(`/api/lessons/${l.body.id}`)).body.group).toBeNull();
    await admin.delete(`/api/lessons/${l.body.id}`);
    expect((await admin.get("/api/groups/not-a-uuid")).status).toBe(404);
  });

  it("lists filter by group and show undated lessons as upcoming", async () => {
    const r = await admin.get("/api/lessons").query({ groupId });
    expect(r.body.total).toBe(5);
    const titles = r.body.items.map((l: { title: string }) => l.title);
    expect(titles).toEqual(expect.arrayContaining([...ACADEMY_24.lessons]));
    expect((await admin.get("/api/groups/options")).body).toEqual([{ id: groupId, name: "Academy 2.4" }]);
  });
});
