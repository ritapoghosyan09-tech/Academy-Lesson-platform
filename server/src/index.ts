import { env } from "./config/env";
import { createApp } from "./app";
import { pool } from "./db/client";
import { startScheduler, stopScheduler } from "./services/scheduler";
import { emailStatus } from "./services/email/mailer";

const app = createApp();
const server = app.listen(env.PORT, () => {
  const e = emailStatus();
  console.log(`[api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  console.log(`[email] ${e.configured ? `SMTP ${e.host}:${e.port} as ${e.from}` : "development mode — emails are logged, not sent"}`);
  startScheduler();
});

function shutdown() {
  stopScheduler();
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
