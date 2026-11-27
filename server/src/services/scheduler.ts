// In-process scheduler: marks overdue submissions and delivers due notifications.
// Safe to run on several instances at once (rows are claimed with FOR UPDATE SKIP LOCKED).
import { env } from "../config/env";
import { claimDue, deliver, recoverStuck, setSchedulerKick } from "./notifications.service";
import { markOverdue } from "./submissions.service";

let timer: NodeJS.Timeout | null = null;
let running = false;
let again = false;

export async function runSchedulerTick() {
  if (running) {
    again = true;
    return { overdue: 0, processed: 0 };
  }
  running = true;
  let overdue = 0;
  let processed = 0;
  try {
    await recoverStuck();
    overdue = await markOverdue();
    for (;;) {
      const batch = await claimDue(20);
      if (!batch.length) break;
      for (const row of batch) {
        await deliver(row);
        processed++;
      }
    }
  } catch (err) {
    console.error("[scheduler] tick failed:", err);
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    setImmediate(() => void runSchedulerTick());
  }
  return { overdue, processed };
}

export function startScheduler() {
  if (!env.SCHEDULER_ENABLED || timer) return;
  let pending: NodeJS.Timeout | null = null;
  setSchedulerKick(() => {
    // Immediate emails (assignment, review, invites) go out within a second of being queued.
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      void runSchedulerTick();
    }, 500);
  });
  timer = setInterval(() => void runSchedulerTick(), env.SCHEDULER_INTERVAL_MS);
  void runSchedulerTick();
  console.log(`[scheduler] running every ${Math.round(env.SCHEDULER_INTERVAL_MS / 1000)}s`);
}

export function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
  setSchedulerKick(null);
}
