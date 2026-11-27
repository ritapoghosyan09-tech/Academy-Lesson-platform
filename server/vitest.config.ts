import path from "node:path";
import { defineConfig } from "vitest/config";

// Integration tests run against a real PostgreSQL database (TEST_DATABASE_URL), never the dev one.
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://academy:academy@localhost:5432/ala_v2_test";

export default defineConfig({
  resolve: { alias: { "@shared": path.resolve(import.meta.dirname, "../shared/src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: TEST_DB,
      APP_URL: "http://localhost:5173",
      ADMIN_EMAIL: "admin@test.local",
      ADMIN_PASSWORD: "admin-password-123",
      ADMIN_NAME: "Test Admin",
      ACADEMY_NAME: "Test Academy",
      SCHEDULER_ENABLED: "false",
    },
  },
});
