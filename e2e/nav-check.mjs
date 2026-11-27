import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
mkdirSync("e2e/screenshots", { recursive: true });
// Navigation checks: global search (Ctrl+K), attention menu, breadcrumbs, sidebar collapse, account menu, mobile drawer + search.
const B = process.env.BASE_URL ?? "http://localhost:4000";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu", "--no-first-run"] });
const res = []; const ok = (n, c, x = "") => res.push(`${c ? "PASS" : "FAIL"}  ${n}${x ? " — " + x : ""}`);
const errs = [];
const ctx = await b.createBrowserContext(); const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(e.message));
await p.setViewport({ width: 1440, height: 900 });
await p.goto(B + "/login", { waitUntil: "networkidle0" });
await p.type("#email", "admin@academy.local"); await p.type("#password", "local-dev-password"); await p.click("button[type=submit]");
await p.waitForFunction(() => location.pathname === "/"); await wait(800);
// global search via ⌘K
await p.keyboard.down("Control"); await p.keyboard.press("KeyK"); await p.keyboard.up("Control");
ok("Ctrl+K focuses search", await p.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Search"));
await p.keyboard.type("pandas"); await wait(900);
const hits = await p.$$eval("[role=listbox] [role=option]", (e) => e.map((x) => x.innerText.split("\n")[0]));
ok("search finds lesson + topic", hits.some((h) => /Intro to Pandas/.test(h)) && hits.some((h) => /DataFrames/.test(h)), JSON.stringify(hits));
await p.screenshot({ path: "e2e/screenshots/nav-search.png" });
await p.keyboard.press("Enter"); await wait(700);
ok("Enter opens first hit", /^\/lessons\/[0-9a-f-]{36}$/.test(new URL(p.url()).pathname), p.url());
// attention menu
await p.click("header button[aria-haspopup=menu][aria-label*='attention'], header button[aria-label='Notifications']"); await wait(300);
const att = await p.$eval("header [role=menu]", (m) => m.innerText).catch(() => "");
ok("bell menu lists review/overdue/failed + dev-mode note", /waiting for review/i.test(att) && /Overdue topics/.test(att) && /development mode/i.test(att), att.replace(/\n/g, " | "));
await p.screenshot({ path: "e2e/screenshots/nav-bell.png" });
const [ov] = await p.$$("xpath/.//header//a[contains(., 'Overdue topics')]"); await ov.click(); await wait(800);
ok("bell link filters overdue", p.url().includes("/submissions?status=OVERDUE") && /Overdue/.test(await p.evaluate(() => document.body.innerText)));
// breadcrumb
const crumb = await p.$eval("nav[aria-label=Breadcrumb]", (n) => n.innerText).catch(() => "");
ok("breadcrumb shows section", /Topic Submissions/.test(crumb), crumb);
// collapse sidebar + persistence
const [col] = await p.$$("xpath/.//aside//button[contains(@aria-label,'Collapse sidebar')]"); await col.click(); await wait(300);
const w1 = await p.$eval("aside", (a) => a.getBoundingClientRect().width);
await p.reload({ waitUntil: "networkidle0" });
const w2 = await p.$eval("aside", (a) => a.getBoundingClientRect().width);
ok("sidebar collapses and stays collapsed", w1 < 80 && w2 < 80, `${w1} ${w2}`);
await p.screenshot({ path: "e2e/screenshots/nav-collapsed.png" });
const [exp] = await p.$$("xpath/.//aside//button[contains(@aria-label,'Expand sidebar')]"); await exp.click(); await wait(300);
ok("sidebar expands", (await p.$eval("aside", (a) => a.getBoundingClientRect().width)) > 200);
// user menu → sign out
await p.click("header button[aria-label='Account menu']"); await wait(200);
await p.screenshot({ path: "e2e/screenshots/nav-user.png" });
const [so] = await p.$$("xpath/.//header//button[@role='menuitem'][contains(., 'Sign out')]"); await so.click();
await p.waitForFunction(() => location.pathname === "/login", { timeout: 5000 }).catch(() => null);
ok("user menu sign out", new URL(p.url()).pathname === "/login");
try {
// mobile drawer
await p.setViewport({ width: 390, height: 844 });
await p.type("#email", "admin@academy.local"); await p.type("#password", "local-dev-password"); await p.click("button[type=submit]");
await p.waitForFunction(() => location.pathname !== "/login"); await wait(600);
await p.click("button[aria-label='Open menu']"); await wait(300);
await p.screenshot({ path: "e2e/screenshots/nav-drawer.png" });
const [nl] = await p.$$("xpath/.//div[@role='dialog']//a[contains(., 'Notifications')]"); await nl.click(); await wait(800);
ok("drawer navigates and closes", new URL(p.url()).pathname === "/notifications" && !(await p.$("div[role=dialog][aria-label=Menu]")));
await p.click("header button[aria-label='Search']"); await wait(300); await p.keyboard.type("ani"); await wait(900);
await p.screenshot({ path: "e2e/screenshots/nav-mobile-search.png" });
ok("mobile search shows results", (await p.$$("[role=listbox] [role=option]")).length > 0);
} catch (e) { ok("mobile section", false, e.message + " @ " + p.url() + " :: " + (await p.evaluate(() => document.body.innerText.slice(0, 200)))); await p.screenshot({ path: "e2e/screenshots/nav-fail.png" }); }
ok("no page errors", errs.length === 0, errs.join("; "));
console.log(res.join("\n"));
await b.close();
