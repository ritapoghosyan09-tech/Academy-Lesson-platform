// Seeds demo data through the API (dev database only!). Prints ids for ui-check.mjs.
const B = (process.env.BASE_URL ?? "http://localhost:4000") + "/api";
const jar = {};
async function call(who, method, path, body) {
  const r = await fetch(B + path, { method, headers: { "Content-Type": "application/json", ...(jar[who] ? { Cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie");
  if (sc) jar[who] = sc.split(";")[0];
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${text}`);
  return data;
}
const local = (days, hh = "18:00") => { const d = new Date(Date.now() + days * 86400000 + 4 * 3600000); return d.toISOString().slice(0, 10) + "T" + hh; };
await call("admin", "POST", "/auth/login", { email: "admin@academy.local", password: "local-dev-password" });
const s = await call("admin", "GET", "/settings");
await call("admin", "PATCH", "/settings", { ...s, academyName: "Armenian Code Academy", academyEmail: "hello@academy.local", academyWebsite: "https://academy.local" });

const people = [
  ["Ani Petrosyan", "ani@academy.local", "Frontend · React", "Senior frontend engineer, 8 years with React."],
  ["Narek Hakobyan", "narek@academy.local", "Backend · Node.js", ""],
  ["Lilit Sargsyan", "lilit@academy.local", "Data Science · Python", "ML engineer and mentor."],
  ["Aram Grigoryan", "aram@academy.local", "DevOps", ""],
  ["Mariam Avetisyan", "mariam@academy.local", "UI/UX Design", ""],
];
const inst = {};
for (const [fullName, email, specialization, bio] of people) inst[email] = await call("admin", "POST", "/instructors", { fullName, email, specialization, bio, status: email.startsWith("aram") ? "INACTIVE" : "ACTIVE", sendInvite: !email.startsWith("aram") });

for (const email of ["ani@academy.local", "narek@academy.local", "lilit@academy.local"]) {
  const { link } = await call("admin", "POST", `/instructors/${inst[email].id}/invite`, {});
  const token = new URL(link).searchParams.get("token");
  await call(email, "POST", "/auth/set-password", { token, password: "instructor-pass-1", confirmPassword: "instructor-pass-1" });
}

const L = async (title, email, days, dl, extra = {}) => call("admin", "POST", "/lessons", { title, courseName: extra.course ?? "Full-Stack Bootcamp", studentGroup: extra.group ?? "FS-24", description: extra.description ?? "", instructorId: email ? inst[email].id : null, startsAt: local(days), topicDeadline: dl === null ? "" : local(dl), status: extra.status ?? (email ? "SCHEDULED" : "DRAFT") });
const topic = (title) => ({ title, description: "A practical session with live coding and a short exercise at the end.", notes: "Please make sure students have Node 22 installed.", topics: [{ title: "Core concepts", details: "Why it exists and when to use it", subtopics: [{ title: "Mental model", details: "" }, { title: "Common mistakes", details: "" }] }, { title: "Hands-on", details: "Build a small feature together", subtopics: [] }], links: [{ label: "Official docs", url: "https://react.dev" }] });

const l1 = await L("React Hooks Deep Dive", "ani@academy.local", 6, 3, { description: "Second lesson in the React module." });
const l2 = await L("REST APIs with Express", "narek@academy.local", 9, 6);
const l3 = await L("Intro to Pandas", "lilit@academy.local", 4, 1, { course: "Data Science Track", group: "DS-3" });
const l4 = await L("State Management Patterns", "ani@academy.local", 13, 10);
const l5 = await L("Authentication & Sessions", "narek@academy.local", 2, 1, { group: "FS-25" });
const l6 = await L("Design Systems 101", "mariam@academy.local", 16, 13, { course: "Product Design" });
const l7 = await L("Kubernetes Basics", null, 20, null, { course: "DevOps Track", group: "DO-1" });
const l8 = await L("SQL Joins Workshop", "lilit@academy.local", 1, 0, { course: "Data Science Track", group: "DS-3" });

await call("ani@academy.local", "PUT", `/portal/lessons/${l1.id}/submission`, topic("Hooks: useState, useEffect and custom hooks"));
await call("narek@academy.local", "PUT", `/portal/lessons/${l2.id}/submission`, topic("Designing REST endpoints"));
await call("admin", "POST", `/submissions/${l2.submission.id}/approve`, { comment: "Looks great, thanks!" });
await call("lilit@academy.local", "PUT", `/portal/lessons/${l3.id}/submission`, topic("DataFrames from zero"));
await call("admin", "POST", `/submissions/${l3.submission.id}/request-revision`, { comment: "Please add a section on groupby and merging." });
console.log(JSON.stringify({ lessons: { l1: l1.id, l2: l2.id, l3: l3.id, l4: l4.id, l5: l5.id, l8: l8.id }, subs: { s1: l1.submission.id, s3: l3.submission.id }, inst: Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, v.id])) }));
