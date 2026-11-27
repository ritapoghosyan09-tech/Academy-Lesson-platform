import pg from "pg";

// Start every run from an empty schema so migrations are exercised from scratch.
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://academy:academy@localhost:5432/ala_v2_test";
  if (!/test/i.test(new URL(url).pathname)) throw new Error(`Refusing to wipe a non-test database: ${url}`);
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await c.end();
}
