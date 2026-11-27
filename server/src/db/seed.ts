// Real reference data for the academy — never demo records.
// Academy 2.4 and its five confirmed lesson identifiers. No dates, deadlines or instructors are invented:
// the lessons start as drafts and the administrator assigns instructors and schedules them in the app.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { db, pool, type Conn } from "./client";
import { appMeta, groups, lessons } from "./schema";

export const ACADEMY_24 = {
  name: "Academy 2.4",
  lessons: ["_ai", "_cpp", "devops-2-4", "js-backend-2-4", "js-frontend-2-4"],
} as const;

const SEED_KEY = "seed:academy-2.4";

/**
 * Creates the Academy 2.4 group and its lessons if they're missing. Safe to run any number of times:
 * unique indexes on lower(group name) and (group, lower(lesson title)) make every insert a no-op on repeat.
 *
 * On normal start-up it runs once (recorded in app_meta), so a group or lesson the administrator later deletes
 * is not silently re-created. `force` (npm run db:seed) restores anything missing.
 */
export async function seedAcademy24(opts: { force?: boolean; conn?: Conn } = {}) {
  const conn = opts.conn ?? db;
  return conn.transaction(async (tx) => {
    // Serialise concurrent starts (several instances) on the same seed.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${SEED_KEY}))`);
    if (!opts.force) {
      const done = await tx.select().from(appMeta).where(eq(appMeta.key, SEED_KEY)).limit(1);
      if (done.length) return { applied: false, groupCreated: false, lessonsCreated: 0 };
    }
    const g = await tx.insert(groups).values({ name: ACADEMY_24.name }).onConflictDoNothing().returning({ id: groups.id });
    const [group] = g.length ? g : await tx.select({ id: groups.id }).from(groups).where(sql`lower(${groups.name}) = lower(${ACADEMY_24.name})`).limit(1);
    let lessonsCreated = 0;
    for (const title of ACADEMY_24.lessons) {
      const r = await tx.insert(lessons).values({ title, groupId: group.id, status: "DRAFT" }).onConflictDoNothing().returning({ id: lessons.id });
      lessonsCreated += r.length;
    }
    await tx.insert(appMeta).values({ key: SEED_KEY, value: new Date().toISOString() }).onConflictDoNothing();
    return { applied: true, groupCreated: g.length > 0, lessonsCreated };
  });
}

// Compare by file name, not import.meta.url: this module is also bundled into migrate.js.
const isMain = Boolean(process.argv[1]) && /^seed\.(ts|js)$/.test(path.basename(process.argv[1])) && path.dirname(path.resolve(process.argv[1])) === path.dirname(fileURLToPath(import.meta.url));
if (isMain) {
  seedAcademy24({ force: true })
    .then((r) => console.log(`[seed] Academy 2.4: ${r.groupCreated ? "group created" : "group already present"}, ${r.lessonsCreated} lesson(s) created`))
    .catch((e) => {
      console.error("[seed] failed:", e);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
