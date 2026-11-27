import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, fromZod } from "../lib/errors";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `No API route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let e: AppError;
  const anyErr = err as { type?: string; status?: number };
  if (err instanceof AppError) e = err;
  else if (err instanceof ZodError) e = fromZod(err);
  else if (anyErr?.type === "entity.parse.failed") e = new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
  else if (anyErr?.type === "entity.too.large") e = new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  else {
    console.error(`[api] ${req.method} ${req.originalUrl} failed:`, err);
    e = new AppError(500, "INTERNAL", "Something went wrong on the server. Please try again.");
  }
  res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) } });
}
