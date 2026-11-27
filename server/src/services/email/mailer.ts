// Email transport. SMTP when configured; otherwise development mode, which logs the message
// to the server console and records it as "Logged (dev mode)" — never as delivered.
import nodemailer, { type Transporter } from "nodemailer";
import type { EmailStatus } from "@shared/types";
import { env } from "../../config/env";

export interface OutgoingEmail { to: { name: string; email: string }; replyTo?: string | null; subject: string; text: string; html?: string }
export type SendOutcome = { mode: "smtp"; messageId: string } | { mode: "dev" };

export function emailStatus(): EmailStatus {
  const host = env.SMTP_HOST?.trim() || null;
  const from = env.EMAIL_FROM?.trim() || null;
  const port = env.SMTP_PORT ?? (env.SMTP_SECURE ? 465 : 587);
  if (!host && !from) return { mode: "dev", configured: false, host: null, port: null, from: null, secure: false, problem: "SMTP is not configured. Emails are logged on the server instead of being sent." };
  if (!host || !from) return { mode: "dev", configured: false, host, port, from, secure: Boolean(env.SMTP_SECURE), problem: `Set ${!host ? "SMTP_HOST" : "EMAIL_FROM"} to enable sending. Emails are logged until then.` };
  return { mode: "smtp", configured: true, host, port, from, secure: Boolean(env.SMTP_SECURE), problem: null };
}

let transporter: Transporter | null = null;
function transport() {
  if (!transporter) {
    const s = emailStatus();
    transporter = nodemailer.createTransport({
      host: s.host!,
      port: s.port!,
      secure: s.secure,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }
  return transporter;
}

/** For tests: forget the cached transport after env changes. */
export function resetTransport() {
  transporter = null;
}

export async function sendEmail(msg: OutgoingEmail): Promise<SendOutcome> {
  const s = emailStatus();
  if (!s.configured) {
    if (env.NODE_ENV !== "test") {
      console.log(
        [
          "──────── [email:dev-mode] not sent — SMTP not configured ────────",
          `To:      ${msg.to.name} <${msg.to.email}>`,
          msg.replyTo ? `ReplyTo: ${msg.replyTo}` : null,
          `Subject: ${msg.subject}`,
          "",
          // One-time sign-in links never go into production logs; admins can copy them from the instructor page.
          env.NODE_ENV === "production" ? msg.text.replace(/(token=)[A-Za-z0-9_-]+/g, "$1[hidden]") : msg.text,
          "──────────────────────────────────────────────────────────────────",
        ].filter((l) => l !== null).join("\n"),
      );
    }
    return { mode: "dev" };
  }
  const info = await transport().sendMail({
    from: s.from!,
    to: { name: msg.to.name, address: msg.to.email },
    replyTo: msg.replyTo || undefined,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
  return { mode: "smtp", messageId: info.messageId };
}
