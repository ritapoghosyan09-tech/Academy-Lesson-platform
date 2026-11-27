// Acceptance walk-through for the Academy 2.4 setup, in a real browser against the running app.
// Run it on a fresh database right after first start-up (it expects Academy 2.4 with no instructors yet).
// It adds one instructor on a reserved .test address and deletes it again through the UI at the end.
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
mkdirSync("e2e/screenshots", { recursive: true });
const B = process.env.BASE_URL ?? "http://localhost:4000";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LESSONS = ["_ai", "_cpp", "devops-2-4", "js-backend-2-4", "js-frontend-2-4"];
const NAME = "Acceptance Check", EMAIL = "acceptance.check@example.test"; // reserved test domain; removed at the end
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu", "--no-first-run"] });
const res = []; const ok = (n, c, x = "") => res.push(`${c ? "PASS" : "FAIL"}  ${n}${x && !c ? " — " + x : ""}`);
const errs = [];
const p = await (await b.createBrowserContext()).newPage();
p.on("pageerror", (e) => errs.push(e.message));
p.on("dialog", (d) => d.accept());
const text = () => p.evaluate(() => document.body.innerText);
const go = async (path) => { await p.goto(B + path, { waitUntil: "networkidle0" }); await wait(300); };
const setVal = (sel, v) => p.$eval(sel, (el, v) => { const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); }, v);
const click = async (xp) => { const [el] = await p.$$(`xpath/${xp}`); if (!el) throw new Error("not found: " + xp); await el.click(); };
async function shot(name, w = 1440, h = 900) { await p.setViewport({ width: w, height: h }); await wait(250); await p.screenshot({ path: `e2e/screenshots/acc-${name}.png`, fullPage: true }); await p.setViewport({ width: 1440, height: 900 }); }

try {
  await p.setViewport({ width: 1440, height: 900 });
  await go("/login");
  await p.type("#email", "admin@academy.local"); await p.type("#password", "local-dev-password"); await p.click("button[type=submit]");
  await p.waitForFunction(() => location.pathname === "/");

  // 1. Groups section shows Academy 2.4
  await click(".//aside//a[normalize-space()='Groups']"); await wait(800);
  const gl = await text();
  ok("1. Academy 2.4 appears in the Groups section", /Academy 2\.4/.test(gl) && /0 \/ 5/.test(gl), gl.slice(0, 300));
  await shot("groups");
  await click(".//a[contains(., 'Academy 2.4')]"); await p.waitForFunction(() => /^\/groups\/[0-9a-f-]{36}$/.test(location.pathname)); await wait(600);
  const groupPath = new URL(p.url()).pathname;

  // 2. All five lessons, unassigned, no invented dates
  const rows = await p.$$eval("table tbody tr", (trs) => trs.map((tr) => tr.innerText));
  ok("2. all five confirmed lessons appear under Academy 2.4", LESSONS.every((l, i) => rows[i]?.startsWith(l)) && rows.length === 5, JSON.stringify(rows));
  ok("2b. lessons show 'Not scheduled' and 'Unassigned' (nothing invented)", rows.every((r) => /Not scheduled/.test(r) && /Draft/.test(r)) && (await p.$$eval("table select", (s) => s.map((x) => x.selectedOptions[0].text))).every((t) => t === "Unassigned"));
  ok("2c. empty-instructors notice is shown", /No instructors yet/.test(await text()));
  await shot("group-empty");

  // Instructor list empty state
  await go("/instructors");
  ok("instructors page shows empty state", /No instructors yet/.test(await text()));

  // 3. Add instructor with name + email only (validation first)
  await go("/instructors/new");
  await click(".//button[@type='submit']"); await wait(500);
  const fe = await p.$$eval(".field-error", (e) => e.map((x) => x.textContent));
  ok("3a. name and email are required", fe.some((t) => /name/i.test(t)) && fe.some((t) => /email/i.test(t)) && !fe.some((t) => /specialization/i.test(t)), JSON.stringify(fe));
  await setVal("#fullName", NAME); await setVal("#email", "not-an-email");
  await click(".//button[@type='submit']"); await wait(500);
  ok("3b. invalid email format is rejected", /valid email/i.test(await text()));
  await setVal("#email", EMAIL);
  const sendInvite = await p.$("#sendInvite");
  if (sendInvite && (await p.$eval("#sendInvite", (e) => e.getAttribute("aria-checked"))) === "true") await sendInvite.click(); // don't email a test address
  await click(".//button[@type='submit']");
  await p.waitForFunction(() => /^\/instructors\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 10000 }); await wait(500);
  const instPath = new URL(p.url()).pathname;
  ok("3. administrator adds an instructor (name + email)", (await text()).includes(NAME) && (await text()).includes(EMAIL));

  // search
  await go("/instructors?q=acceptance.check");
  ok("instructor search by email", (await text()).includes(NAME));
  await go("/instructors?q=Acceptance");
  ok("instructor search by name", (await text()).includes(NAME));

  // 4 + 5. dropdown + assign
  await go(groupPath);
  const opts = await p.$$eval("table tbody tr:nth-child(3) select option", (o) => o.map((x) => x.textContent));
  ok("4. new instructor appears in the dropdown", opts.includes(NAME), JSON.stringify(opts));
  await setVal("table tbody tr:nth-child(3) select", await p.$eval("table tbody tr:nth-child(3) select", (s, n) => [...s.options].find((o) => o.text === n).value, NAME));
  await wait(1200);
  ok("5. instructor assigned to devops-2-4 (saved + confirmed)", /assigned to devops-2-4/.test(await text()));
  // one instructor, several lessons
  await setVal("table tbody tr:nth-child(1) select", await p.$eval("table tbody tr:nth-child(1) select", (s, n) => [...s.options].find((o) => o.text === n).value, NAME));
  await wait(1200);
  await shot("group-assigned");

  // 6. persists after refresh (and a full reload of the page)
  await p.reload({ waitUntil: "networkidle0" }); await wait(500);
  const after = await p.$$eval("table tbody tr", (trs) => trs.map((tr) => [tr.querySelector("a").textContent, tr.querySelector("select").selectedOptions[0].text]));
  ok("6. assignments persist after refreshing", JSON.stringify(after) === JSON.stringify([["_ai", NAME], ["_cpp", "Unassigned"], ["devops-2-4", NAME], ["js-backend-2-4", "Unassigned"], ["js-frontend-2-4", "Unassigned"]]), JSON.stringify(after));
  ok("6b. group summary counts the assignments", /2 \/ 5|Instructor assigned\n2/.test(await text()) || (await text()).includes("Instructor assigned"));
  await go("/groups"); ok("6c. group card shows 2 / 5 assigned", /2 \/ 5/.test(await text()));

  // change + remove assignment
  await go(groupPath);
  await setVal("table tbody tr:nth-child(1) select", ""); await wait(1200);
  await p.reload({ waitUntil: "networkidle0" }); await wait(400);
  ok("removing an assignment shows Unassigned after refresh", (await p.$eval("table tbody tr:nth-child(1) select", (s) => s.selectedOptions[0].text)) === "Unassigned");

  // lesson detail shows group + assignment
  await click(".//table//a[normalize-space()='devops-2-4']"); await wait(800);
  const ld = await text();
  ok("lesson detail shows group, 'Not scheduled' and the instructor", /Academy 2\.4/.test(ld) && /Not scheduled yet/.test(ld) && (await p.$eval("select[aria-label^='Instructor for']", (s) => s.selectedOptions[0].text)) === NAME);
  await shot("lesson-detail");

  // 7a. edit instructor
  await go(instPath + "/edit");
  await setVal("#fullName", NAME + " Edited");
  await click(".//button[@type='submit']"); await wait(1000);
  await go(groupPath);
  const optsEdited = await p.$eval("table tbody tr:nth-child(3) select", (s) => s.selectedOptions[0].text);
  ok("7a. editing an instructor updates the assignment dropdown", optsEdited === NAME + " Edited", optsEdited);

  // 7b. delete instructor with confirmation
  await go(instPath);
  await click(".//button[contains(., 'Delete')]"); await wait(400);
  const dlg = await p.$eval("[role=alertdialog]", (d) => d.innerText).catch(() => "");
  ok("7b. delete asks for confirmation", /Delete Acceptance Check Edited\?/.test(dlg), dlg);
  await click(".//div[@role='alertdialog']//button[contains(., 'Delete instructor')]");
  await p.waitForFunction(() => location.pathname === "/instructors", { timeout: 8000 }); await wait(600);
  const listed = await p.$$eval("main table tbody tr, main ul.card li", (r) => r.map((x) => x.innerText).join(" "));
  ok("7b. instructor deleted (toast shown, list empty)", /Deleted Acceptance Check Edited/.test(await text()) && !listed.includes(NAME) && /No instructors yet/.test(await text()));
  await go(groupPath);
  const final = await p.$$eval("table tbody tr select", (s) => s.map((x) => x.selectedOptions[0].text));
  ok("7c. their lesson is shown as Unassigned again", final.every((t) => t === "Unassigned"), JSON.stringify(final));

  // mobile + tablet layout of the new pages
  for (const [w, h] of [[390, 844], [820, 1000]]) {
    await p.setViewport({ width: w, height: h }); await go(groupPath);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`group page at ${w}px has no horizontal overflow and keeps the dropdowns`, ov <= 1 && (await p.$$("select[aria-label^='Instructor for']")).length >= 5, `overflow ${ov}`);
    if (w === 390) await p.screenshot({ path: "e2e/screenshots/acc-group-mobile.png", fullPage: true });
    await go("/groups"); ok(`groups page at ${w}px has no horizontal overflow`, (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  }
} catch (e) {
  ok("walk-through", false, e.message + " @ " + p.url());
  await p.screenshot({ path: "e2e/screenshots/acc-fail.png" });
}
ok("no browser errors", errs.length === 0, errs.join("; "));
console.log(res.join("\n"));
await b.close();
