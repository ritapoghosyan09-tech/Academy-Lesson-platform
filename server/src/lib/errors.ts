import type { ZodError } from "zod";
import { fieldErrors } from "@shared/schemas";

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

export const badRequest = (m: string, code = "BAD_REQUEST") => new AppError(400, code, m);
export const unauthorized = (m = "Please sign in to continue.") => new AppError(401, "UNAUTHORIZED", m);
export const forbidden = (m = "You don’t have permission to do this.") => new AppError(403, "FORBIDDEN", m);
export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found. It may have been deleted.`);
export const conflict = (m: string, fields?: Record<string, string>) => new AppError(409, "CONFLICT", m, fields);
export const validationFailed = (fields: Record<string, string>, m = "Please fix the highlighted fields.") => new AppError(422, "VALIDATION_ERROR", m, fields);
export const fromZod = (e: ZodError) => validationFailed(fieldErrors(e));
