import type { Request, Response } from "express";
import { changePasswordSchema, forgotPasswordSchema, loginSchema, setPasswordSchema } from "@shared/schemas";
import { env, isProd } from "../config/env";
import { SESSION_COOKIE } from "../middleware/auth";
import { badRequest } from "../lib/errors";
import { parse } from "../lib/validate";
import * as auth from "../services/auth.service";
import { getSettings, publicConfig } from "../services/settings.service";

const cookieOpts = () => ({ httpOnly: true, sameSite: "lax" as const, secure: isProd, path: "/", maxAge: env.SESSION_TTL_DAYS * 86_400_000 });

export async function login(req: Request, res: Response) {
  const { email, password } = parse(loginSchema, req.body);
  const token = await auth.login(email, password);
  res.cookie(SESSION_COOKIE, token, cookieOpts());
  return me(Object.assign(req, { user: (await auth.userForSession(token)) ?? undefined }), res);
}

export async function logout(req: Request, res: Response) {
  await auth.destroySession(req.cookies?.[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
}

export async function me(req: Request, res: Response) {
  const u = req.user!;
  res.json({ user: { id: u.id, email: u.email, name: u.name, role: u.role, instructorId: u.instructorId }, config: publicConfig(await getSettings()) });
}

export async function tokenInfo(req: Request, res: Response) {
  const token = String(req.query.token ?? "");
  if (!token || token.length > 200) throw badRequest("Missing token");
  const info = await auth.tokenInfo(token);
  res.json(info ? { valid: true, ...info } : { valid: false });
}

export async function setPassword(req: Request, res: Response) {
  const { token, password } = parse(setPasswordSchema, req.body);
  const session = await auth.setPasswordWithToken(token, password);
  res.cookie(SESSION_COOKIE, session, cookieOpts());
  req.user = (await auth.userForSession(session)) ?? undefined;
  return me(req, res);
}

export async function forgotPassword(req: Request, res: Response) {
  const { email } = parse(forgotPasswordSchema, req.body);
  await auth.requestPasswordReset(email);
  res.json({ ok: true, message: "If an account exists for that email, a reset link is on its way." });
}

export async function changePassword(req: Request, res: Response) {
  const v = parse(changePasswordSchema, req.body);
  await auth.changePassword(req.user!.id, req.sessionId, v.currentPassword, v.newPassword);
  res.json({ ok: true });
}
