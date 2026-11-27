import type { NextFunction, Request, Response } from "express";
import { allowedOrigins } from "../config/env";
import { forbidden } from "../lib/errors";

/**
 * CSRF defence in depth (cookies are also SameSite=Lax): state-changing requests must come from
 * the app's own origin. Browsers always send Origin on cross-site POST/PUT/PATCH/DELETE.
 */
export function originCheck(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (origin && !allowedOrigins.includes(origin)) throw forbidden("Cross-site request blocked.");
  next();
}
