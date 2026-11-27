// Accounts, sessions and one-time tokens (invites / password resets).
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import type { SessionUser } from "@shared/types";
import { env } from "../config/env";
import { db, type Conn } from "../db/client";
import { authTokens, instructors, sessions, users } from "../db/schema";
import { AppError, validationFailed } from "../lib/errors";
import { hashPassword, verifyPassword } from "../lib/password";
import { logActivity } from "./activity.service";

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export async function login(email: string, password: string) {
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.toLowerCase()}`).limit(1);
  const ok = await verifyPassword(password, u?.passwordHash);
  if (!u || !ok) throw new AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
  if (u.role === "INSTRUCTOR" && u.instructorId) {
    const inst = await db.query.instructors.findFirst({ where: eq(instructors.id, u.instructorId) });
    if (inst?.status !== "ACTIVE") throw new AppError(403, "ACCOUNT_INACTIVE", "Your instructor account is inactive. Contact the academy administrator.");
  }
  const token = await createSession(u.id);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  return token;
}

export async function createSession(userId: string) {
  const token = newToken();
  await db.insert(sessions).values({ id: sha256(token), userId, expiresAt: new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000) });
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  return token;
}

export async function destroySession(token: string | undefined) {
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
}

/** Resolves a session cookie to the signed-in user (checked on every request). */
export async function userForSession(token: string | undefined): Promise<(SessionUser & { sessionId: string }) | null> {
  if (!token || token.length > 100) return null;
  const sid = sha256(token);
  const [row] = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role, instructorId: users.instructorId, fullName: instructors.fullName, instStatus: instructors.status })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(instructors, eq(instructors.id, users.instructorId))
    .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  if (row.role === "INSTRUCTOR" && row.instStatus !== "ACTIVE") return null;
  return { id: row.id, email: row.email, name: row.fullName ?? row.name ?? row.email, role: row.role, instructorId: row.instructorId, sessionId: sid };
}

// ---------- one-time tokens ----------

export async function issueToken(conn: Conn, userId: string, purpose: "INVITE" | "RESET") {
  const token = newToken();
  // Only the newest link of each kind works.
  await conn.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt)));
  const days = purpose === "INVITE" ? 7 : 1;
  await conn.insert(authTokens).values({ id: sha256(token), userId, purpose, expiresAt: new Date(Date.now() + days * 86_400_000) });
  return `${env.APP_URL.replace(/\/$/, "")}/${purpose === "INVITE" ? "accept-invite" : "reset-password"}?token=${token}`;
}

export async function setPasswordWithToken(token: string, password: string) {
  const [t] = await db.select().from(authTokens).where(eq(authTokens.id, sha256(token))).limit(1);
  if (!t || t.usedAt || t.expiresAt < new Date()) throw new AppError(400, "INVALID_TOKEN", "This link is invalid or has expired. Ask the academy administrator for a new one.");
  const user = await db.transaction(async (tx) => {
    await tx.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, t.id));
    const [u] = await tx.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, t.userId)).returning();
    await tx.delete(sessions).where(eq(sessions.userId, u.id)); // sign out everywhere
    await logActivity(tx, { actorUserId: u.id, entityType: "user", entityId: u.id, action: t.purpose === "INVITE" ? "invite_accepted" : "password_reset", summary: t.purpose === "INVITE" ? `${u.email} activated their instructor account` : `${u.email} reset their password` });
    return u;
  });
  return createSession(user.id);
}

export async function tokenInfo(token: string) {
  const [t] = await db.select({ purpose: authTokens.purpose, expiresAt: authTokens.expiresAt, usedAt: authTokens.usedAt, email: users.email }).from(authTokens).innerJoin(users, eq(users.id, authTokens.userId)).where(eq(authTokens.id, sha256(token))).limit(1);
  if (!t || t.usedAt || t.expiresAt < new Date()) return null;
  return { purpose: t.purpose, email: t.email };
}

/** Always succeeds from the caller's view so the endpoint doesn't reveal which emails have accounts. */
export async function requestPasswordReset(email: string) {
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.toLowerCase()}`).limit(1);
  if (!u || !u.passwordHash) return;
  const { enqueueAccountEmail } = await import("./notifications.service");
  await db.transaction(async (tx) => {
    const link = await issueToken(tx, u.id, "RESET");
    await enqueueAccountEmail(tx, { type: "PASSWORD_RESET", user: u, link });
  });
}

export async function changePassword(userId: string, currentSessionId: string | undefined, current: string, next: string) {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || !(await verifyPassword(current, u.passwordHash))) throw validationFailed({ currentPassword: "Current password is incorrect" });
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
  // keep this session, end all others
  await db.delete(sessions).where(currentSessionId ? and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)) : eq(sessions.userId, userId));
}
