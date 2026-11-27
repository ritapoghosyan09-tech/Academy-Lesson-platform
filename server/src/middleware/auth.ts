import type { NextFunction, Request, Response } from "express";
import { forbidden, unauthorized } from "../lib/errors";
import { userForSession } from "../services/auth.service";

export const SESSION_COOKIE = "ala_sid";

/** Loads the signed-in user (if any) from the session cookie on every request. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const u = await userForSession(req.cookies?.[SESSION_COOKIE]);
  if (u) {
    const { sessionId, ...user } = u;
    req.user = user;
    req.sessionId = sessionId;
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw unauthorized();
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw unauthorized();
  if (req.user.role !== "ADMIN") throw forbidden("Only administrators can do this.");
  next();
}

export function requireInstructor(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw unauthorized();
  if (req.user.role !== "INSTRUCTOR" || !req.user.instructorId) throw forbidden("This area is for instructors.");
  next();
}
