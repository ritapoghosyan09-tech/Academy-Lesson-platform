import puppeteer from "puppeteer-core";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const OUT = process.env.SCREENSHOT_DIR ?? path.join(here, "screenshots");
mkdirSync(OUT, { recursive: true });
const ids = JSON.parse(readFileSync(path.join(here, "ids.json"), "utf8"));
const B = process.env.BASE_URL ?? "http://localhost:4000";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-sync"] });
const problems = [];
const results = [];
const dialogs = [];
const check = (name, ok, extra = "") => { results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); if (!ok) problems.push(name); };

async function newPage(w, h) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  p.on("console", (m) => m.type() === "error" && !/401|Failed to load resource/.test(m.text()) && problems.push(`console@${p.url()}: ${m.text()}`));
  p.on("pageerror", (e) => problems.push(`pageerror@${p.url()}: ${e.message}`));
  p.on("dialog", (d) => { dialogs.push(`${d.type()}@${new URL(p.url()).pathname}${new URL(p.url()).search}`); d.accept(); });
  return p;
}
async function setVal(p, sel, v) {
  await p.$eval(sel, (el, v) => {
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  }, v);
}
async function login(p, email, password, landing) {
  await p.goto(B + "/login", { waitUntil: "networkidle0" });
  await p.type("#email", email);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await p.waitForFunction((l) => location.pathname === l, { timeout: 15000 }, landing);
  await wait(500);
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const text = (p) => p.evaluate(() => document.body.innerText);
async function visit(p, path, tag, expectText) {
  await p.goto(B + path, { waitUntil: "networkidle0" });
  await wait(400);
  const ov = await overflow(p);
  const t = await text(p);
  const has = !expectText || t.toLowerCase().includes(expectText.toLowerCase());
  check(`${tag} ${path} renders${expectText ? ` “${expectText}”` : ""}`, has, !has ? t.slice(0, 200).replace(/\n/g, " | ") : "");
  check(`${tag} ${path} no horizontal overflow`, ov <= 1, `overflow ${ov}px`);
  await p.screenshot({ path: `${OUT}/${tag}-${path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png` });
}

// ---------- signed-out ----------
{
  const p = await newPage(1440, 900);
  await p.goto(B + "/lessons", { waitUntil: "networkidle0" });
  check("signed-out redirect to login with next", p.url().includes("/login?next=%2Flessons"), p.url());
  await p.type("#email", "admin@academy.local");
  await p.type("#password", "wrong-password");
  await p.click("button[type=submit]");
  await wait(800);
  check("wrong password shows an error", (await text(p)).match(/incorrect|invalid|wrong/i) !== null);
  await p.screenshot({ path: OUT + "/desk-login-error.png" });
  await setVal(p, "#password", "local-dev-password");
  await p.click("button[type=submit]");
  await p.waitForFunction(() => location.pathname === "/lessons", { timeout: 15000 });
  check("login returns to the requested page", true);
  await p.close();
}

// ---------- admin pages at two sizes ----------
const adminPages = [["/", "Welcome back"], ["/lessons", "React Hooks Deep Dive"], ["/lessons/new", "New lesson"], [`/lessons/${ids.lessons.l1}`, "React Hooks Deep Dive"], [`/lessons/${ids.lessons.l1}/edit`, "Edit lesson"], ["/instructors", "Ani Petrosyan"], ["/instructors/new", "Add instructor"], [`/instructors/${ids.inst["ani@academy.local"]}`, "Ani Petrosyan"], ["/submissions", "Topic Submissions"], [`/submissions/${ids.subs.s1}`, "Hooks: useState"], [`/submissions/record?lessonId=${ids.lessons.l4}`, "Record on behalf"], ["/notifications", "Notifications"], ["/notifications?view=history", "Logged (dev mode)"], ["/settings", "Academy information"], ["/settings?tab=reminders", "First reminder"], ["/settings?tab=email", "Dev mode"], ["/settings?tab=preferences", "Academy time zone"], ["/settings?tab=account", "Change password"], ["/does-not-exist", "Page not found"]];
for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "mob"]]) {
  const p = await newPage(w, h);
  await login(p, "admin@academy.local", "local-dev-password", "/");
  for (const [path, t] of adminPages) await visit(p, path, tag, t);
  await p.close();
}

// ---------- admin flows ----------
{
  const p = await newPage(1440, 900);
  await login(p, "admin@academy.local", "local-dev-password", "/");
  const dash = await text(p);
  check("dashboard shows overdue + pending counts", /Overdue/.test(dash) && /Pending/i.test(dash));

  // Lesson form validation and create
  await p.goto(B + "/lessons/new", { waitUntil: "networkidle0" });
  await setVal(p, "#title", "");
  await p.click("button[type=submit]");
  await wait(600);
  const errs = await p.$$eval(".field-error", (els) => els.map((e) => e.textContent));
  check("lesson form shows field errors", errs.length > 0, JSON.stringify(errs));
  await p.screenshot({ path: OUT + "/flow-lesson-errors.png" });
  await setVal(p, "#title", "Testing with Vitest");
  await setVal(p, "#courseName", "Full-Stack Bootcamp");
  const scheduled = await p.$("input[type=radio][value=SCHEDULED]");
  if (scheduled) await scheduled.click();
  const instSel = await p.$("#instructorId");
  await setVal(p, "#instructorId", ids.inst["ani@academy.local"]);
  await p.click("button[type=submit]");
  await p.waitForFunction(() => /^\/lessons\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 10000 }).catch(() => null);
  await wait(700);
  const lt = await text(p);
  check("create lesson via form → detail page", /Testing with Vitest/.test(lt) && /^\/lessons\/[0-9a-f-]{36}$/.test(new URL(p.url()).pathname), p.url() + " " + (await p.$$eval(".field-error", (els) => els.map((e) => e.textContent))).join(","));
  check("new lesson lists its planned emails", /Lesson assigned/i.test(lt) && /Submission reminder/i.test(lt) && /Deadline reminder/i.test(lt) && /Overdue notice/i.test(lt));
  void instSel;
  await p.screenshot({ path: OUT + "/flow-lesson-created.png", fullPage: true });

  // Approve a submission
  await p.goto(B + `/submissions/${ids.subs.s1}`, { waitUntil: "networkidle0" });
  const [approveBtn] = await p.$$("xpath/.//button[normalize-space()='Approve']");
  await approveBtn.click();
  await wait(400);
  await p.type("#comment", "Nice structure.");
  await p.screenshot({ path: OUT + "/flow-approve-modal.png" });
  const modalBtns = await p.$$("xpath/.//div[@role='dialog']//button[normalize-space()='Approve']");
  await modalBtns[0].click();
  await wait(1200);
  const st = await text(p);
  check("approve via modal → Approved", /Approved/.test(st) && /Nice structure/.test(st));
  await p.screenshot({ path: OUT + "/flow-approved.png", fullPage: true });

  // Notification preview + reschedule
  await p.goto(B + "/notifications", { waitUntil: "networkidle0" });
  const rows = await p.$$("tbody tr");
  if (rows.length) await rows[0].click();
  await wait(900);
  const pv = await p.$eval("[role=dialog]", (d) => d.innerText).catch(() => "");
  check("notification preview opens with subject + body", /subject/i.test(pv) && pv.length > 120, pv.slice(0, 120));
  await p.screenshot({ path: OUT + "/flow-preview.png" });
  await p.keyboard.press("Escape");
  await wait(300);
  const menu = await p.$("tbody tr button[aria-label='More actions']");
  await menu.click();
  const [resched] = await p.$$("xpath/.//button[@role='menuitem'][contains(., 'eschedule')]");
  await resched.click();
  await wait(400);
  await p.screenshot({ path: OUT + "/flow-reschedule.png" });
  check("reschedule modal opens", Boolean(await p.$("[role=dialog] #scheduledFor")));
  await p.keyboard.press("Escape");

  // Custom message
  await wait(300);
  const [newMsg] = await p.$$("xpath/.//button[normalize-space()='New message']");
  await newMsg.click();
  await wait(400);
  await setVal(p, "#instructorId", ids.inst["narek@academy.local"]);
  await setVal(p, "#subject", "Room change for Friday");
  await setVal(p, "#message", "Hi Narek, Friday's lesson moves to room 204.");
  const [sched] = await p.$$("xpath/.//div[@role='dialog']//button[normalize-space()='Schedule message']");
  await sched.click();
  await wait(1200);
  check("custom message scheduled", /Room change for Friday/.test(await text(p)));

  // Settings save
  await p.goto(B + "/settings?tab=reminders", { waitUntil: "networkidle0" });
  await setVal(p, "#firstReminderDays", "2");
  const [save] = await p.$$("xpath/.//button[normalize-space()='Save settings']");
  await save.click();
  await wait(1000);
  check("settings save shows confirmation", /Settings saved/.test(await text(p)));
  await setVal(p, "#firstReminderDays", "0");
  const [save2] = await p.$$("xpath/.//button[normalize-space()='Save settings']");
  await save2.click();
  await wait(600);
  check("settings validation error shown", /At least 1 day/.test(await text(p)));
  await p.screenshot({ path: OUT + "/flow-settings-error.png" });

  // Test email (dev mode)
  await p.goto(B + "/settings?tab=email", { waitUntil: "networkidle0" });
  const [sendTest] = await p.$$("xpath/.//button[normalize-space()='Send test']");
  await sendTest.click();
  await wait(1200);
  check("test email reports dev mode honestly", /written to the server log, not sent/.test(await text(p)));
  await p.close();
}

// ---------- instructor portal ----------
for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "mob"]]) {
  const p = await newPage(w, h);
  await login(p, "lilit@academy.local", "instructor-pass-1", "/portal");
  await visit(p, "/portal", `${tag}-portal`, "Needs your topic");
  await visit(p, `/portal/lessons/${ids.lessons.l3}`, `${tag}-portal`, "Changes requested");
  await visit(p, "/portal/account", `${tag}-portal`, "Change password");
  await visit(p, `/portal/lessons/${ids.lessons.l1}`, `${tag}-portal`, "not available");
  await p.goto(B + "/", { waitUntil: "networkidle0" });
  await wait(300);
  check(`${tag} instructor sent away from admin area`, new URL(p.url()).pathname === "/portal", p.url());
  await p.close();
}
{
  const p = await newPage(1440, 900);
  await login(p, "lilit@academy.local", "instructor-pass-1", "/portal");
  await p.goto(B + `/portal/lessons/${ids.lessons.l3}`, { waitUntil: "networkidle0" });
  const [rev] = await p.$$("xpath/.//button[contains(., 'Revise topic')]");
  await rev.click();
  await wait(500);
  await setVal(p, "#topic-title", "DataFrames from zero (with groupby & merge)");
  const [submit] = await p.$$("xpath/.//button[contains(., 'Submit changes')]");
  await submit.click();
  await wait(1300);
  const t = await text(p);
  check("instructor resubmits revision → Submitted v2", /Submitted/.test(t) && /Version 2/.test(t), t.slice(0, 200));
  await p.screenshot({ path: OUT + "/flow-portal-resubmitted.png", fullPage: true });

  // Pending lesson: submit a first topic with validation
  await p.goto(B + `/portal/lessons/${ids.lessons.l8}`, { waitUntil: "networkidle0" });
  const [submitFirst] = await p.$$("xpath/.//button[contains(., 'Submit topic')]");
  await submitFirst.click();
  await wait(600);
  check("portal editor validates empty topic", (await p.$$(".field-error")).length > 0);
  await p.screenshot({ path: OUT + "/flow-portal-errors.png" });
  await p.close();
}

check("unsaved-changes guard fired when leaving the edited settings form", dialogs.some((d) => d.startsWith("beforeunload@/settings")), dialogs.join(", "));
console.log(results.join("\n"));
console.log(problems.length ? "\nPROBLEMS:\n" + [...new Set(problems)].join("\n") : "\nNO PROBLEMS");
await browser.close();
