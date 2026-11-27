// Validated environment configuration. Secrets live only in process.env (never sent to the browser).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

function loadDotEnv() {
  for (const file of [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../.env")]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
    break;
  }
}
if (process.env.NODE_ENV !== "test") loadDotEnv();
// On Render the public address is provided automatically; APP_URL only needs setting for a custom domain.
if (!process.env.APP_URL?.trim() && process.env.RENDER_EXTERNAL_URL) process.env.APP_URL = process.env.RENDER_EXTERNAL_URL;

const bool = z.enum(["true", "false", "1", "0", ""]).optional().transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_SSL: bool,
  APP_URL: z.string().url().default("http://localhost:5173"),
  CORS_ORIGINS: z.string().default(""),
  TRUST_PROXY: z.string().default("1"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_NAME: z.string().optional(),
  ACADEMY_NAME: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_SECURE: bool,
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  SCHEDULER_ENABLED: z.string().optional().transform((v) => v !== "false"),
  SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(1000).default(30000),
});

// Empty values (e.g. `SMTP_PORT=` in .env or a blank dashboard field) mean "not set".
const parsed = schema.superRefine((v, ctx) => {
  // In production a missing APP_URL would block every sign-in (origin check) and break email links.
  if (v.NODE_ENV === "production" && !process.env.APP_URL?.trim()) ctx.addIssue({ code: "custom", path: ["APP_URL"], message: "required in production (the public https:// address of the app)" });
}).safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== "")));
if (!parsed.success) {
  console.error("[config] invalid environment:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  process.exit(1);
}
export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";

/** Origins allowed to call the API with credentials (the app itself + optional extras). */
// Outside production the API's own address is allowed too, so the built app also works when opened directly
// on the API port (e.g. `npm start` locally) and not only through the Vite dev server.
export const allowedOrigins = [
  new URL(env.APP_URL).origin,
  ...env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  ...(isProd ? [] : [`http://localhost:${env.PORT}`, `http://127.0.0.1:${env.PORT}`]),
];
