import { useMemo, useState } from "react";
import { BellRing, Building2, KeyRound, Mail, SlidersHorizontal } from "lucide-react";
import { DATE_FORMATS, TIME_FORMATS, type DateFormat, type TimeFormat } from "@shared/enums";
import { emailSchema, settingsInputSchema } from "@shared/schemas";
import type { NotificationItem, Settings } from "@shared/types";
import { z } from "zod";
import { api } from "@/api/client";
import { useEmailStatus, useInvalidate, useSettings } from "@/api/hooks";
import { useAuth } from "@/lib/auth";
import { makeFormat } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader, Tabs } from "@/components/ui/data";
import { ErrorState, Notice, SkeletonPage, useToast } from "@/components/ui/feedback";
import { Field, FormError, StickyActions, Toggle, useForm } from "@/components/ui/form";
import { ChangePasswordForm } from "@/components/forms/ChangePassword";
import { useUrlFilters } from "@/lib/url";

type Tab = "academy" | "reminders" | "email" | "preferences" | "account";

export function SettingsPage() {
  const q = useSettings();
  const f = useUrlFilters(["tab"] as const);
  const tab = (f.values.tab || "academy") as Tab;
  return (
    <>
      <PageHeader eyebrow="Admin" title="Settings" description="Academy details, reminder timing, email delivery and your account." />
      <Tabs value={tab} onChange={(v) => f.set({ tab: v === "academy" ? null : v })} tabs={[
        { value: "academy" as const, label: "Academy" },
        { value: "reminders" as const, label: "Reminders" },
        { value: "email" as const, label: "Email" },
        { value: "preferences" as const, label: "Preferences" },
        { value: "account" as const, label: "Account" },
      ]} />
      <div className="max-w-3xl">
        {tab === "email" ? <EmailTab /> : tab === "account" ? <Card title="Change password" icon={<KeyRound className="size-4" />} description="Other devices are signed out when you change it."><ChangePasswordForm /></Card> :
          q.isLoading ? <SkeletonPage /> : q.isError || !q.data ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <SettingsForm key={q.data.updatedAt} s={q.data} tab={tab} />}
      </div>
    </>
  );
}

const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

function SettingsForm({ s, tab }: { s: Settings; tab: Exclude<Tab, "email" | "account"> }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const { refresh } = useAuth();
  const f = useForm({
    academyName: s.academyName, academyEmail: s.academyEmail, academyWebsite: s.academyWebsite, timeZone: s.timeZone, dateFormat: s.dateFormat as DateFormat, timeFormat: s.timeFormat as TimeFormat,
    defaultDeadlineDays: String(s.defaultDeadlineDays), firstReminderDays: String(s.firstReminderDays), deadlineReminderHours: String(s.deadlineReminderHours),
    sendOverdueNotice: s.sendOverdueNotice, notifyOnAssignment: s.notifyOnAssignment, notifyOnReview: s.notifyOnReview,
  }, { guard: true });
  const v = f.values;
  const zones = useMemo(() => {
    let list: string[] = [];
    try { list = Intl.supportedValuesOf("timeZone"); } catch { list = []; }
    return list.includes(v.timeZone) ? list : [v.timeZone, ...list];
  }, [v.timeZone]);
  const sample = makeFormat({ academyName: v.academyName, timeZone: v.timeZone, dateFormat: v.dateFormat, timeFormat: v.timeFormat, defaultDeadlineDays: 0 });

  async function save() {
    const payload = { ...v, defaultDeadlineDays: num(v.defaultDeadlineDays), firstReminderDays: num(v.firstReminderDays), deadlineReminderHours: num(v.deadlineReminderHours) };
    const r = await f.submit(settingsInputSchema, payload, () => api<Settings>("/settings", { method: "PATCH", body: payload }));
    if (r) {
      await Promise.all([invalidate(), refresh()]);
      toast.success("Settings saved.");
    }
  }
  const numberInput = (key: "defaultDeadlineDays" | "firstReminderDays" | "deadlineReminderHours", min: number, max: number) => (
    <input id={key} type="number" inputMode="numeric" min={min} max={max} step={1} className={f.cls(key, "max-w-40")} value={v[key]} onChange={(e) => f.set(key, e.target.value)} {...f.props(key)} />
  );

  return (
    <form noValidate className="pb-28" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <FormError message={f.formError} />
      {tab === "academy" && (
        <Card title="Academy information" icon={<Building2 className="size-4" />} description="How your academy appears in the app and in emails.">
          <div className="grid gap-5">
            <Field id="academyName" label="Academy name" required error={f.errors.academyName} hint="Shown in the app and in every email.">
              <input id="academyName" className={f.cls("academyName")} maxLength={80} value={v.academyName} onChange={(e) => f.set("academyName", e.target.value)} {...f.props("academyName")} />
            </Field>
            <Field id="academyEmail" label="Contact email" error={f.errors.academyEmail} hint="Used as the reply-to address, so instructors’ replies reach you.">
              <input id="academyEmail" type="email" className={f.cls("academyEmail")} value={v.academyEmail} onChange={(e) => f.set("academyEmail", e.target.value)} {...f.props("academyEmail")} />
            </Field>
            <Field id="academyWebsite" label="Website" error={f.errors.academyWebsite}>
              <input id="academyWebsite" type="url" placeholder="https://" className={f.cls("academyWebsite")} value={v.academyWebsite} onChange={(e) => f.set("academyWebsite", e.target.value)} {...f.props("academyWebsite")} />
            </Field>
          </div>
        </Card>
      )}
      {tab === "reminders" && (
        <div className="space-y-5">
          <Card title="Reminder timing" icon={<BellRing className="size-4" />} description="When instructors are reminded about their topic deadline.">
            <div className="grid gap-5">
              <Field id="firstReminderDays" label="First reminder" required error={f.errors.firstReminderDays} hint="Days before the topic deadline. 1–30.">
                <div className="flex items-center gap-2">{numberInput("firstReminderDays", 1, 30)}<span className="text-sm text-fg-muted">days before the deadline</span></div>
              </Field>
              <Field id="deadlineReminderHours" label="Final reminder" required error={f.errors.deadlineReminderHours} hint="Hours before the topic deadline. 1–168.">
                <div className="flex items-center gap-2">{numberInput("deadlineReminderHours", 1, 168)}<span className="text-sm text-fg-muted">hours before the deadline</span></div>
              </Field>
              <Field id="defaultDeadlineDays" label="Default topic deadline" required error={f.errors.defaultDeadlineDays} hint="Pre-filled when you create a lesson. You can change it per lesson.">
                <div className="flex items-center gap-2">{numberInput("defaultDeadlineDays", 0, 60)}<span className="text-sm text-fg-muted">days before the lesson</span></div>
              </Field>
              <Notice>Reminders are sent only while a topic hasn’t been submitted. Changing these timings updates every reminder that is still scheduled, except ones you rescheduled by hand.</Notice>
            </div>
          </Card>
          <Card title="Automatic emails" description="Choose which events send an email to the instructor.">
            <div className="space-y-5">
              <Toggle id="notifyOnAssignment" label="Lesson assigned" description="Email instructors when a lesson is scheduled for them." checked={v.notifyOnAssignment} onChange={(x) => f.set("notifyOnAssignment", x)} />
              <Toggle id="notifyOnReview" label="Review results" description="Email instructors when their topic is approved or needs a revision." checked={v.notifyOnReview} onChange={(x) => f.set("notifyOnReview", x)} />
              <Toggle id="sendOverdueNotice" label="Overdue notice" description="Email instructors when the deadline passes without a topic." checked={v.sendOverdueNotice} onChange={(x) => f.set("sendOverdueNotice", x)} />
            </div>
          </Card>
        </div>
      )}
      {tab === "preferences" && (
        <Card title="Preferences" icon={<SlidersHorizontal className="size-4" />} description="Time zone and how dates and times are displayed.">
          <div className="grid gap-5">
            <Field id="timeZone" label="Academy time zone" required error={f.errors.timeZone} hint="Lesson times, deadlines and reminders use this time zone.">
              <select id="timeZone" className={f.cls("timeZone")} value={v.timeZone} onChange={(e) => f.set("timeZone", e.target.value)} {...f.props("timeZone")}>
                {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
              </select>
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="dateFormat" label="Date format" error={f.errors.dateFormat}>
                <select id="dateFormat" className={f.cls("dateFormat")} value={v.dateFormat} onChange={(e) => f.set("dateFormat", e.target.value as DateFormat)}>
                  {DATE_FORMATS.map((d) => <option key={d} value={d}>{{ DMY: "Day / month / year", MDY: "Month / day / year", YMD: "Year-month-day" }[d]}</option>)}
                </select>
              </Field>
              <Field id="timeFormat" label="Time format" error={f.errors.timeFormat}>
                <select id="timeFormat" className={f.cls("timeFormat")} value={v.timeFormat} onChange={(e) => f.set("timeFormat", e.target.value as TimeFormat)}>
                  {TIME_FORMATS.map((t) => <option key={t} value={t}>{t === "24h" ? "24-hour" : "12-hour (AM/PM)"}</option>)}
                </select>
              </Field>
            </div>
            <p className="text-[13px] text-fg-muted">Preview: <span className="text-fg">{sample.dateTime(new Date())}</span></p>
          </div>
        </Card>
      )}
      <StickyActions note={f.dirty ? "Unsaved changes" : `Last saved ${makeFormat({ academyName: "", timeZone: s.timeZone, dateFormat: s.dateFormat, timeFormat: s.timeFormat, defaultDeadlineDays: 0 }).dateTime(s.updatedAt)}`}>
        <Button type="submit" variant="primary" loading={f.busy} disabled={!f.dirty}>Save settings</Button>
      </StickyActions>
    </form>
  );
}

function EmailTab() {
  const q = useEmailStatus();
  const { user } = useAuth();
  const toast = useToast();
  const invalidate = useInvalidate();
  const f = useForm({ to: user?.email ?? "" });
  const [result, setResult] = useState<NotificationItem | null>(null);
  if (q.isLoading) return <SkeletonPage />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  return (
    <div className="space-y-5">
      <Card title="Email delivery" icon={<Mail className="size-4" />} action={e.mode === "smtp" ? <Badge t="green">SMTP configured</Badge> : <Badge t="amber">Dev mode</Badge>}>
        {e.mode === "smtp" ? (
          <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[140px_1fr]">
            <dt className="text-fg-faint">Server</dt><dd className="break-all">{e.host}:{e.port}{e.secure ? " (TLS)" : ""}</dd>
            <dt className="text-fg-faint">Sender</dt><dd className="break-all">{e.from}</dd>
          </dl>
        ) : (
          <div className="space-y-3 text-sm text-fg-muted">
            <p>No SMTP server is configured, so emails are <b className="text-fg">not sent</b>. Each one is written to the server log and recorded as <i>Logged (dev mode)</i> in Notifications.</p>
            <p>To send real email, set <code className="rounded bg-subtle px-1.5 py-0.5 text-[12.5px]">SMTP_HOST</code>, <code className="rounded bg-subtle px-1.5 py-0.5 text-[12.5px]">SMTP_PORT</code>, <code className="rounded bg-subtle px-1.5 py-0.5 text-[12.5px]">SMTP_USER</code>, <code className="rounded bg-subtle px-1.5 py-0.5 text-[12.5px]">SMTP_PASS</code> and <code className="rounded bg-subtle px-1.5 py-0.5 text-[12.5px]">EMAIL_FROM</code> in the server environment and restart it. These are kept on the server and never shown here.</p>
          </div>
        )}
        {e.problem && <div className="mt-4"><Notice tone="danger">{e.problem}</Notice></div>}
      </Card>
      <Card title="Send a test email">
        <form noValidate className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start" onSubmit={async (ev) => {
          ev.preventDefault();
          setResult(null);
          const r = await f.submit(z.object({ to: emailSchema }), f.values, () => api<NotificationItem>("/settings/test-email", { body: f.values }));
          if (r) {
            setResult(r);
            await invalidate();
            if (r.status === "SENT") toast.success(`Test email sent to ${r.recipientEmail}.`);
            else if (r.status === "LOGGED") toast.success("Test email written to the server log (dev mode).");
            else toast.error(r.lastError ?? "The test email could not be sent.");
          }
        }}>
          <Field id="to" label="Recipient" className="flex-1" error={f.errors.to}>
            <input id="to" type="email" className={f.cls("to")} value={f.values.to} onChange={(ev) => f.set("to", ev.target.value)} {...f.props("to")} />
          </Field>
          <Button type="submit" loading={f.busy} className="sm:mt-[26px]">Send test</Button>
        </form>
        <FormError message={f.formError} />
        {result && (
          <div className="mt-4 max-w-xl">
            {result.status === "SENT" ? <Notice tone="success">Delivered to the SMTP server. Check the inbox for {result.recipientEmail}.</Notice>
              : result.status === "LOGGED" ? <Notice tone="warn">Dev mode: the email was written to the server log, not sent.</Notice>
              : <Notice tone="danger">Failed: {result.lastError ?? "unknown error"}</Notice>}
          </div>
        )}
      </Card>
    </div>
  );
}
