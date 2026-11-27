import type { ZodType } from "zod";
import { fromZod, notFound } from "./errors";

/** Parses input with a zod schema; failures become 422 with per-field messages. */
export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw fromZod(r.error);
  return r.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Route ids must be UUIDs; anything else is simply "not found". */
export function idParam(value: unknown, what: string): string {
  if (typeof value !== "string" || !UUID.test(value)) throw notFound(what);
  return value;
}

export function paginate(page = 1, pageSize = 20) {
  return { page, pageSize, offset: (page - 1) * pageSize };
}
export function paged<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export const escapeLike = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
