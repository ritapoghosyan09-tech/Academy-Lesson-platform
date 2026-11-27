import request from "supertest";
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { db, pool } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";

export const ADMIN = { email: "admin@test.local", password: "admin-password-123" };
export { db, pool, sql };

let app: Express | null = null;
export function getApp() {
  return (app ??= createApp());
}

const TABLES = ["app_meta", "groups", "activity_log", "notifications", "submission_events", "submission_links", "submission_subtopics", "submission_topics", "topic_submissions", "lessons", "auth_tokens", "sessions", "users", "instructors", "settings"];

/** Empty every table, then recreate the settings row and the first admin. */
export async function resetDb() {
  await runMigrations();
  await db.execute(sql.raw(`truncate ${TABLES.join(", ")} restart identity cascade`));
  const log = console.log;
  console.log = () => undefined;
  await runMigrations();
  console.log = log;
}

export type Agent = ReturnType<typeof request.agent>;

export async function login(email: string, password: string): Promise<Agent> {
  const a = request.agent(getApp());
  const r = await a.post("/api/auth/login").send({ email, password });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}
export const loginAdmin = () => login(ADMIN.email, ADMIN.password);

/** "YYYY-MM-DDTHH:mm" in the academy time zone (Asia/Yerevan by default, UTC+4, no DST). */
export function yerevanLocal(msFromNow: number) {
  const d = new Date(Date.now() + msFromNow + 4 * 3_600_000);
  return d.toISOString().slice(0, 16);
}
export const DAY = 86_400_000;
export const HOUR = 3_600_000;

/** Creates an instructor and returns its id and invitation link (from the queued email row). */
export async function createInstructor(admin: Agent, over: Record<string, unknown> = {}) {
  const r = await admin.post("/api/instructors").send({ fullName: "Ani Petrosyan", email: `ani${Math.random().toString(36).slice(2, 8)}@test.local`, specialization: "Frontend", bio: "", status: "ACTIVE", sendInvite: true, ...over });
  if (r.status !== 201) throw new Error(`create instructor: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body as { id: string; email: string; fullName: string };
}

/** Accepts an invitation by issuing a fresh link through the admin API, then setting a password. */
export async function activateInstructor(admin: Agent, instructorId: string, password = "instructor-pass-1") {
  const inv = await admin.post(`/api/instructors/${instructorId}/invite`).send({});
  if (inv.status !== 200) throw new Error(`invite: ${inv.status} ${JSON.stringify(inv.body)}`);
  const token = new URL(inv.body.link).searchParams.get("token")!;
  const a = request.agent(getApp());
  const r = await a.post("/api/auth/set-password").send({ token, password, confirmPassword: password });
  if (r.status !== 200) throw new Error(`set-password: ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}

export async function createLesson(admin: Agent, instructorId: string | null, over: Record<string, unknown> = {}) {
  const body = { title: "Intro to React", courseName: "Frontend 101", studentGroup: "FE-1", description: "", instructorId, startsAt: yerevanLocal(10 * DAY), topicDeadline: yerevanLocal(7 * DAY), status: instructorId ? "SCHEDULED" : "DRAFT", ...over };
  const r = await admin.post("/api/lessons").send(body);
  if (r.status !== 201) throw new Error(`create lesson: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body as { id: string; submission: { id: string; status: string } | null };
}

export async function notificationsFor(lessonId: string) {
  const r = await db.execute<{ type: string; status: string; scheduled_for: Date; dedupe_key: string | null; cancel_reason: string | null; recipient_email: string; pinned: boolean }>(
    sql`select type, status, scheduled_for, dedupe_key, cancel_reason, recipient_email, pinned from notifications where lesson_id = ${lessonId} order by scheduled_for`,
  );
  return r.rows.map((row) => ({ ...row, scheduled_for: new Date(row.scheduled_for) }));
}

export const content = (over: Record<string, unknown> = {}) => ({
  title: "Hooks in depth",
  description: "useState, useEffect and custom hooks with real examples.",
  notes: "",
  topics: [{ title: "useState", details: "", subtopics: [{ title: "Lazy init", details: "" }] }, { title: "useEffect", details: "Cleanup", subtopics: [] }],
  links: [{ label: "Docs", url: "https://react.dev" }],
  ...over,
});
