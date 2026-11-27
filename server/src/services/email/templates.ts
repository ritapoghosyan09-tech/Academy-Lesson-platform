// Plain, professional email content for every notification type.
import type { NotificationType } from "@shared/enums";
import { env } from "../../config/env";
import { formatDateTime } from "../../lib/format";
import type { AppSettings } from "../settings.service";

export interface TemplateContext {
  type: NotificationType;
  settings: AppSettings;
  recipientName: string;
  lesson?: { id: string; title: string; courseName: string | null; studentGroup: string | null; startsAt: Date | null; topicDeadline: Date | null } | null;
  submission?: { title: string | null; reviewComment: string | null; version: number } | null;
  customSubject?: string | null;
  customMessage?: string | null;
  actionUrl?: string | null; // invite / reset link (secret)
}

const appUrl = () => env.APP_URL.replace(/\/$/, "");

export function renderEmail(c: TemplateContext) {
  const s = c.settings;
  const when = (d: Date | null | undefined) => (d ? formatDateTime(d, s) : "—");
  const l = c.lesson;
  const lessonLines = l
    ? [
        `Lesson:   ${l.title}`,
        l.courseName ? `Course:   ${l.courseName}` : null,
        l.studentGroup ? `Group:    ${l.studentGroup}` : null,
        `Date:     ${l.startsAt ? when(l.startsAt) : "To be scheduled"}`,
        l.topicDeadline ? `Topics due: ${when(l.topicDeadline)}` : null,
      ].filter(Boolean).join("\n")
    : "";
  const portal = l ? `${appUrl()}/portal/lessons/${l.id}` : `${appUrl()}/portal`;
  const hi = `Hello ${c.recipientName},`;
  const sign = `\n\nThank you,\n${s.academyName}${s.academyWebsite ? `\n${s.academyWebsite}` : ""}`;

  let subject = "";
  let body = "";
  switch (c.type) {
    case "LESSON_ASSIGNED":
      subject = `New lesson assigned: ${l?.title}`;
      body = `${hi}\n\nYou have been assigned a lesson at ${s.academyName}.\n\n${lessonLines}\n\nPlease submit your proposed topic before the deadline:\n${portal}`;
      break;
    case "FIRST_REMINDER":
      subject = `Reminder: submit your topic for “${l?.title}”`;
      body = `${hi}\n\nThis is a reminder to submit your proposed topic for the lesson below.\n\n${lessonLines}\n\nSubmit it here:\n${portal}`;
      break;
    case "DEADLINE_REMINDER":
      subject = `Topic deadline approaching: ${l?.title}`;
      body = `${hi}\n\nThe topic submission deadline for this lesson is ${when(l?.topicDeadline)}. We haven’t received your topic yet.\n\n${lessonLines}\n\nSubmit it here:\n${portal}`;
      break;
    case "OVERDUE_NOTICE":
      subject = `Topic submission overdue: ${l?.title}`;
      body = `${hi}\n\nThe deadline to submit your topic for this lesson has passed (${when(l?.topicDeadline)}). Please submit it as soon as possible.\n\n${lessonLines}\n\nSubmit it here:\n${portal}`;
      break;
    case "TOPIC_APPROVED":
      subject = `Topic approved: ${l?.title}`;
      body = `${hi}\n\nYour topic “${c.submission?.title ?? ""}” for the lesson below has been approved.\n\n${lessonLines}${c.submission?.reviewComment ? `\n\nComment from the academy:\n${c.submission.reviewComment}` : ""}\n\nView it here:\n${portal}`;
      break;
    case "REVISION_REQUESTED":
      subject = `Revision requested: ${l?.title}`;
      body = `${hi}\n\nThe academy has reviewed your topic “${c.submission?.title ?? ""}” and asked for changes.\n\nRequested changes:\n${c.submission?.reviewComment ?? ""}\n\n${lessonLines}\n\nUpdate and resubmit it here:\n${portal}`;
      break;
    case "ACCOUNT_INVITE":
      subject = `You’re invited to ${s.academyName} Lesson Assistant`;
      body = `${hi}\n\n${s.academyName} has created an instructor account for you. You’ll use it to see your assigned lessons and submit lesson topics.\n\nSet your password here (the link is valid for 7 days):\n${c.actionUrl ?? "[link]"}`;
      break;
    case "PASSWORD_RESET":
      subject = `Reset your ${s.academyName} password`;
      body = `${hi}\n\nSomeone asked to reset the password for your account. If it was you, choose a new password here (valid for 24 hours):\n${c.actionUrl ?? "[link]"}\n\nIf you didn’t ask for this, you can ignore this email.`;
      break;
    case "CUSTOM":
      subject = c.customSubject ?? "Message from the academy";
      body = `${hi}\n\n${c.customMessage ?? ""}${l ? `\n\n${lessonLines}\n\n${portal}` : ""}`;
      break;
    case "TEST":
      subject = `Test email from ${s.academyName} Lesson Assistant`;
      body = `${hi}\n\nThis is a test email. If you can read it, outgoing email is working.`;
      break;
  }
  const text = body + sign;
  return { subject, text, html: toHtml(text) };
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

function toHtml(text: string) {
  const linked = esc(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#5b3df5">$1</a>');
  return `<!doctype html><html><body style="margin:0;background:#f5f5f8;padding:24px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;border:1px solid #e6e6ef;color:#1c1d26;font-size:15px;line-height:1.6;white-space:pre-wrap">${linked}</div></body></html>`;
}

/** Copy of the body safe to keep in history: secret links are removed. */
export function redactSecrets(text: string, secret: string | null | undefined) {
  return secret ? text.split(secret).join("[secure link — removed from history]") : text;
}
