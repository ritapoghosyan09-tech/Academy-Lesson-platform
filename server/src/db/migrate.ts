// Applies SQL migrations, creates the settings row and (first run only) the first admin account.
// Runs automatically before the server starts in production (`npm start`).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { env } from "../config/env";
import { db, pool } from "./client";
import { settings, users } from "./schema";
import { hashPassword } from "../lib/password";
import { seedAcademy24 } from "./seed";

function migrationsFolder() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const p of [path.resolve(here, "../../drizzle"), path.resolve(here, "../drizzle"), path.resolve(process.cwd(), "drizzle"), path.resolve(process.cwd(), "server/drizzle")]) {
    if (existsSync(path.join(p, "meta/_journal.json"))) return p;
  }
  throw new Error("Migrations folder not found");
}

/**
 * Refuses to run on a database that already holds tables from something else (for example the earlier
 * Next.js version of this app, which used the same table names). Nothing is changed in that case.
 */
async function assertOwnDatabase() {
  const r = await db.execute<{ ours: boolean; tables: string | null }>(sql`
    select to_regclass('drizzle.__drizzle_migrations') is not null as ours,
           (select string_agg(table_name, ', ' order by table_name) from information_schema.tables where table_schema = 'public') as tables`);
  const { ours, tables } = r.rows[0];
  if (!ours && tables) {
    throw new Error(`This database already contains tables that were not created by this app (${tables}). ` +
      "Nothing was changed. Point DATABASE_URL at a new, empty PostgreSQL database.");
  }
}

export async function runMigrations() {
  await assertOwnDatabase();
  await migrate(db, { migrationsFolder: migrationsFolder() });
  await db.insert(settings).values({ id: 1, academyName: env.ACADEMY_NAME?.trim() || "Academy" }).onConflictDoNothing();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(sql`${users.role} = 'ADMIN'`);
  if (n === 0) {
    const email = env.ADMIN_EMAIL?.trim().toLowerCase();
    const pw = env.ADMIN_PASSWORD;
    if (email && pw && pw.length >= 10) {
      await db.insert(users).values({ email, name: env.ADMIN_NAME?.trim() || "Administrator", passwordHash: await hashPassword(pw), role: "ADMIN" });
      console.log(`[migrate] created first admin account: ${email}`);
    } else {
      console.warn("[migrate] no admin account yet — set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) and restart.");
    }
  }
  const seeded = await seedAcademy24();
  if (seeded.applied && process.env.NODE_ENV !== "test") console.log(`[migrate] Academy 2.4 set up (${seeded.lessonsCreated} lesson(s) added)`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runMigrations()
    .then(() => console.log("[migrate] database is up to date"))
    .catch((e) => {
      console.error("[migrate] failed:", e);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
