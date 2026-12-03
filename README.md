# Academy Lesson Assistant

An internal web app for running an academy's lesson schedule. Administrators plan lessons and assign instructors. Instructors use their own sign-in to submit each lesson's topic. Reminders go out by email automatically, and administrators review and approve the topics.

**Stack**
- **Frontend:** React 19, TypeScript, Vite and Tailwind CSS 4.
- **API:** Node.js with Express 5 and TypeScript.
- **Database:** PostgreSQL through Drizzle ORM.
- **Email:** SMTP (nodemailer).

The frontend and API are one deployable service: Express serves the built React app.

---

## Features

| Area | What you get |
|---|---|
| **Dashboard** | Totals for lessons, upcoming lessons, instructors, topics received, pending and overdue. Also: an overview of submission statuses, upcoming lessons, recent activity, quick actions, and a warning when email is in dev mode. |
| **Groups** | Cohorts of lessons, such as **Academy 2.4**. You can create, rename and delete a group (its lessons are kept). The group page lists its lessons with an instructor dropdown on each one. A change saves immediately and shows "Unassigned" when nobody is set. The page also shows how many lessons are assigned, unassigned and scheduled. |
| **Lessons** | Create, read, update and delete lessons. Search, filter (status, instructor, date range, upcoming/past) and paginate. Statuses: Draft, Scheduled, Completed, Cancelled. Assigning an instructor and a topic deadline schedules the lesson and plans its emails. The lesson page shows every email planned for it. |
| **Instructors** | Create, read, update and delete instructors. Only the full name and email are required (email is unique and case-insensitive); specialization and bio are optional. Profile with assigned lessons and submission history. Account invitations: instructors set their own password from an emailed link. Deactivating an instructor signs them out and stops their reminders. Deleting one moves their scheduled lessons back to Draft; the lessons are never deleted. |
| **Topic submissions** | Instructors submit a title, a description, an optional outline (topics → subtopics), links and notes. Statuses: Pending, Submitted, Approved, Revision Requested, Overdue. Admins can approve (with an optional comment) or request a revision (comment required). Every submitted version is kept as a snapshot in the history. Admins can also record a topic on an instructor's behalf, correct it, or delete and reset it. Missed deadlines are marked Overdue automatically, and late submissions are still accepted. |
| **Instructor portal** | "My lessons", grouped into Needs your topic, Upcoming and Past. Instructors submit and revise topics, see review comments and the history, and change their password. They only ever see their own scheduled or completed lessons. |
| **Notifications** | Automatic emails: lesson assigned, first reminder (default 3 days before the deadline), deadline reminder (default 24 hours before), overdue notice, topic approved, revision requested, plus account invitations and password resets. Scheduled and History views have filters. You can preview the real email, reschedule it (a rescheduled time stays fixed), cancel, retry a failed email, delete it from history, and send custom messages. |
| **Settings** | Academy name, contact email (used as reply-to) and website. Reminder timing: changing it reschedules every waiting reminder. Toggles for the automatic emails. Email delivery status and a test email. Time zone and date/time formats. Changing your own password. |

### Academy 2.4 (real data)
The first time the app starts on a database, it creates the **Academy 2.4** group with its five confirmed lessons:
- `_ai`
- `_cpp`
- `devops-2-4`
- `js-backend-2-4`
- `js-frontend-2-4`

Nothing else is created: there are **no instructors, email addresses, dates or deadlines**. The lessons start as undated drafts. The administrator adds the real instructors, assigns them, and schedules each lesson when its date is confirmed. Instructors are only emailed once a lesson is scheduled.

The seed is safe to run more than once:
- Unique indexes on the group name and on (group, lesson name) prevent duplicates.
- It runs once automatically and is recorded in `app_meta`, so a lesson you delete later is not re-created on restart.
- `npm run db:seed` restores any missing Academy 2.4 records without creating duplicates.

### Interface
- **Look:** a light theme only, with white surfaces on a soft neutral background. Primary text is #171923 and the one accent colour is a professional blue (#3563E9). There are no gradients, dark surfaces or heavy shadows. All colours and sizes are defined as tokens in `client/src/index.css`.
- **Consistent controls:** buttons and inputs share one 36 px height and 8 px corner radius, plus the same focus ring and hover states. Each submission status has its own colour: Pending amber, Submitted blue, Approved green, Revision Requested violet, Overdue red.
- **Admin navigation:**
  - The sidebar is persistent on desktop and can be collapsed (the choice is remembered). Tablets get an icon rail and phones a slide-out drawer.
  - The top bar shows breadcrumbs and a global search across lessons, instructors and topics (**Ctrl/⌘ K**).
  - A bell lists what needs attention: topics waiting for review, overdue topics, failed emails, and a dev-mode warning.
  - An account menu lets you change your password or sign out.
- **Instructor portal:**
  - Phones get a bottom tab bar.
  - "My lessons" opens with a summary (to submit / in review / approved) and shows lesson cards with deadline indicators.
  - On phones, lesson details come before the topic.
- **Responsive:** every page has been checked at 1440, 1280, 820 and 390 px wide without horizontal overflow. Tables turn into lists on phones.

### How reminders stay reliable
- Every planned email is a database row with a **unique deduplication key**. Planning reminders twice, or saving the same lesson again, can never create duplicates.
- The scheduler runs inside the app every 30 seconds and claims due emails with `FOR UPDATE SKIP LOCKED`. Two app instances therefore can't send the same email.
- Before anything is sent, the app **checks again whether the email still makes sense**: the topic may already be submitted, the lesson cancelled or reassigned, the deadline moved, or the instructor deactivated. If it no longer applies, the email is cancelled with a reason instead of sent.
- **Failed sends are retried twice**: after 5 minutes, then after 30 minutes. After that the email is marked **Failed** with the SMTP error, and an admin can retry it from the Notifications page.
- **Dev mode**: if `SMTP_HOST` and `EMAIL_FROM` aren't set, nothing is sent. Each email is printed to the server log and recorded as **"Logged (dev mode)"**, never as "Sent". The dashboard, the Notifications page and Settings all show this clearly.

### Security
- Sessions are kept in the database. The cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production) holds a random token, and only its SHA-256 hash is stored.
- Passwords are hashed with scrypt, and a timing-safe comparison avoids revealing which accounts exist.
- Invitation and reset links are single-use, expire (invite: 7 days, reset: 24 hours), and are stored only as hashes. They are removed from the stored email text once the email has been sent.
- Every input is validated on the server with zod. Errors are handled in one place with proper status codes and field-level messages: 401, 403, 404, 409, 413, 422 and 429.
- Role separation: admin routes need the ADMIN role and portal routes the INSTRUCTOR role. Instructors can only reach their own lessons.
- Other protections:
  - Helmet with a strict Content Security Policy.
  - CORS restricted to `APP_URL`.
  - An Origin check on all state-changing requests (CSRF defence).
  - Rate limits on sign-in, password reset and invitation endpoints.
  - A 200 kB limit on JSON bodies.
- SMTP credentials and other secrets live only in server environment variables. The browser bundle contains none.

---

## Project structure

```
shared/                 Types, enums, zod schemas, time-zone helpers (used by client + server)
server/
  drizzle/              SQL migrations (generated by drizzle-kit)
  src/
    config/env.ts       Validated environment
    db/                 Drizzle schema, client, migration runner (+ first admin)
    routes/             Express routers (auth, portal, admin)
    controllers/        Thin HTTP layer: parse → service → respond
    services/           Business logic (lessons, instructors, submissions, notifications, scheduler, email)
    middleware/         Auth/roles, origin check, error handling
    lib/                Errors, validation helpers, passwords, formatting
  tests/                Integration tests (Vitest + Supertest + real PostgreSQL + local SMTP server)
client/
  src/
    api/                Fetch client + React Query hooks
    components/         UI kit, layouts, forms (topic editor, password)
    pages/              admin/, portal/, auth/
    lib/                Auth context, formatting, URL filters
```

---

## Run it locally

Requirements: **Node.js 20+** and **PostgreSQL 14+**.

```bash
npm install
cp .env.example .env          # then fill in DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:migrate            # creates tables, the first admin account and Academy 2.4
npm run dev                   # API on :4000, app on http://localhost:5173
```

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Then add an instructor and open the invitation link. In dev mode the link is printed in the server log, and Instructors → *Resend invitation* also shows it so you can copy it. Sign in as that instructor in a private window to use the portal.

### Production build (single server)
```bash
npm run build                 # builds client/dist and server/dist
npm start                     # runs migrations, then serves API + app on PORT
```

### Tests
```bash
# needs an empty PostgreSQL database whose name contains "test"
TEST_DATABASE_URL=postgresql://USER:PASS@localhost:5432/academy_test npm test
npm run typecheck
```

The tests cover:
- authentication, roles, rate limiting and invitation/reset flows;
- CRUD, validation, pagination and filters;
- the whole submission workflow;
- reminder planning, rescheduling, deduplication, the send-time checks and dev mode;
- real SMTP delivery, rejection and retries, against a local SMTP server.

The test run **wipes** the test database first and refuses to run against a database whose name doesn't contain "test".

Browser checks for every page at desktop and phone sizes, plus the main flows, are in [`e2e/`](e2e/README.md). Screenshots are in [`docs/screenshots/`](docs/screenshots).

---

## Deploy on Render (browser only)

The step-by-step checklist is in [`DEPLOY.md`](DEPLOY.md). In short, `render.yaml` creates:
- **One web service:** the API plus the built app, on the *free* plan.
- **The database:** a free Neon PostgreSQL database, whose connection string you paste as `DATABASE_URL`.

The first start runs the migrations, creates the first admin from `ADMIN_*`, and creates Academy 2.4. Nothing else is inserted.

The production safeguards:
- **Foreign database:** the migration refuses to run on a database that already holds another app's tables (for example the earlier Next.js version). Nothing is changed in that case.
- **Address:** on Render the app's public address is taken from `RENDER_EXTERNAL_URL` automatically. Set `APP_URL` only for a custom domain. Production refuses to start without one of them.
- **Restarts and redeploys** never duplicate data and never change the admin's password.
- **Dev mode:** without SMTP, emails are only logged, and the one-time sign-in links are hidden in production logs.

Manual setup without the Blueprint:
- **Build command:** `npm ci --include=dev && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/api/health`
- **Environment:** `NODE_ENV=production`, `NODE_VERSION=22`, `DATABASE_URL` (the *Internal* URL of an **empty** database), and `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ACADEMY_NAME`.

---

## Environment variables

See `.env.example` for the full annotated list. The key ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (`DATABASE_SSL=true` if SSL is required and not in the URL) |
| `APP_URL` | Public URL, used for email links and as the only allowed browser origin. On Render it defaults to `RENDER_EXTERNAL_URL`; required elsewhere in production |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | First admin, created when no admin exists |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Email delivery; without `SMTP_HOST` + `EMAIL_FROM`, dev mode |
| `TRUST_PROXY` | Proxies in front of the app (Render: 1) |
| `SCHEDULER_ENABLED`, `SCHEDULER_INTERVAL_MS` | Background scheduler |

API reference: [`docs/API.md`](docs/API.md).

---

## Known limitations

- **ORM:** the spec asked for Prisma, but the build environment couldn't download Prisma's engine binaries, so the app uses **Drizzle ORM** (approved during the build). It does the same job: a typed schema, SQL migrations in `server/drizzle/` and typed queries.
- **Scheduler:** it runs inside the web process, not as a separate worker. It is safe with several instances, but it only runs while the app is awake (see the Render free-plan note).
- **Rate limits** are kept in memory per instance. With several instances, each one keeps its own counters.
- **Email layout** is simple: a plain-text body plus basic HTML. There is no custom template editor.
- **PDF generation** isn't implemented. A submission's content is already stored as structured data (title, description, topics → subtopics, links, notes), which is the input a future PDF generator would use.
- **Not included, as specified:** AI or LLM features and a student dashboard.
- **Accounts:** there is one admin role; more admins can be added in the database. Instructors can't change their own name or email; an admin does that.
