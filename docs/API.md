# API reference

Base path: `/api`. All bodies are JSON. Authentication uses the `ala_sid` session cookie that
`POST /auth/login` sets. Call the API from the same origin as the app; requests that change
data and come from other origins are rejected with `403`.

**Times.** Responses contain ISO-8601 UTC timestamps. Inputs named `startsAt`, `topicDeadline` and
`scheduledFor` are **local times in the academy time zone**, written `YYYY-MM-DDTHH:mm`
(for example `2026-12-03T18:00`). The time zone is set in Settings and defaults to Asia/Yerevan.

**Errors** always look like this:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please fix the highlighted fields.", "fields": { "title": "Lesson title is required" } } }
```

| Status | Meaning |
|---|---|
| 400 | Malformed JSON or an invalid/expired one-time link |
| 401 | Not signed in |
| 403 | Wrong role, inactive account, or cross-site request |
| 404 | Not found (including malformed ids) |
| 409 | Conflict with the current state (duplicate email, already approved, not cancellable, …) |
| 413 | Body larger than 200 kB |
| 422 | Validation failed (`fields` holds the field messages) |
| 429 | Rate limited |

**Pagination.** List endpoints accept `page` (from 1) and `pageSize` (5–100, default 20). They return:
```json
{ "items": [...], "total": 42, "page": 1, "pageSize": 20, "pageCount": 3 }
```
Unknown or invalid query values are ignored.

---

## Public & authentication

| Method & path | Body / query | Result |
|---|---|---|
| `GET /health` | | `{ ok: true }` (503 if the database is unreachable) |
| `POST /auth/login` | `{ email, password }` | `{ user, config }` and sets the cookie. Limit: 10 failed attempts per 15 minutes per IP+email |
| `POST /auth/logout` | | `{ ok: true }` |
| `GET /auth/me` | | `{ user, config }`. `user` = `{ id, email, name, role, instructorId }`; `config` = academy name, time zone, formats, default deadline days |
| `PUT /auth/password` | `{ currentPassword, newPassword, confirmPassword }` | `{ ok: true }`. Signs out every other session |
| `POST /auth/forgot-password` | `{ email }` | Always `{ ok: true, message }`, whether or not the account exists |
| `GET /auth/token?token=` | | `{ valid: false }` or `{ valid: true, purpose: "INVITE" \| "RESET", email }` |
| `POST /auth/set-password` | `{ token, password, confirmPassword }` | `{ user, config }` and signs the user in. The link stops working |

Passwords need at least 10 characters.

---

## Instructor portal (role INSTRUCTOR)

| Method & path | Body | Result |
|---|---|---|
| `GET /portal/lessons` | | The instructor's Scheduled and Completed lessons, each with `submission { id, status }` |
| `GET /portal/lessons/:lessonId` | | `{ lesson, submission, canEdit }`. Returns 404 for other instructors' lessons and for drafts |
| `PUT /portal/lessons/:lessonId/submission` | Submission content (below) | The same shape as `GET`. Status becomes `SUBMITTED` and the version increases. Returns `409` once approved or when the lesson is no longer scheduled |

**Submission content**
```json
{
  "title": "Hooks in depth",
  "description": "What students will learn…",
  "notes": "",
  "topics": [ { "title": "useState", "details": "", "subtopics": [ { "title": "Lazy init", "details": "" } ] } ],
  "links": [ { "label": "Docs", "url": "https://react.dev" } ]
}
```
`title` and `description` are required. Up to 50 topics with up to 30 subtopics each, and up to 30 links. Links must be `http(s)`.

---

## Admin (role ADMIN)

### Dashboard
`GET /dashboard` returns:
- `totals { lessons, upcoming, instructors, topicsReceived, pending, overdue }`
- `submissionStatus { PENDING, SUBMITTED, APPROVED, REVISION_REQUESTED, OVERDUE }`
- `upcomingLessons[]`
- `activity[]`
- `email` (delivery status)
- `scheduledNotifications`

### Lessons
| Method & path | Notes |
|---|---|
| `GET /lessons` | Query: `q`, `status` (DRAFT/SCHEDULED/COMPLETED/CANCELLED), `instructorId`, `groupId`, `from`, `to` (`YYYY-MM-DD`, academy time zone), `when` (upcoming/past/all), `sort` (date_asc/date_desc/updated), `page`, `pageSize` |
| `GET /lessons/options` | `[{ id, title, startsAt, status }]` for pickers |
| `POST /lessons` | `{ title, groupId?, courseName?, studentGroup?, description?, instructorId?, startsAt?, topicDeadline?, status? }` → 201 + lesson. Returns 409 if the group already has a lesson with that name |
| `GET /lessons/:id` | Lesson with `instructor` and `submission` |
| `PATCH /lessons/:id` | Same body as `POST` (full form) |
| `DELETE /lessons/:id` | 204. Deletes the lesson, its submission and its scheduled emails. Sent emails stay in history |
| `PUT /lessons/:id/instructor` | `{ instructorId: uuid \| null }` assigns, changes or removes the instructor → the lesson. Returns 422 if the instructor is unknown or inactive, and 409 when removing the instructor from a *scheduled* lesson. A draft lesson sends no email |

Rules:
- `startsAt` may be empty for Draft and Cancelled lessons. It is required for Scheduled and Completed ones. Undated lessons count as "upcoming".
- `SCHEDULED` needs an active instructor and a topic deadline.
- The deadline must be before the lesson starts.
- Scheduling opens a `PENDING` submission and plans the emails.
- Reassigning the lesson to another instructor resets the submission.

### Groups
| Method & path | Notes |
|---|---|
| `GET /groups` | `[{ id, name, description, lessonCount, assignedCount, createdAt, updatedAt }]`, sorted by name |
| `GET /groups/options` | `[{ id, name }]` for pickers |
| `POST /groups` | `{ name, description? }` → 201 + group. Returns 409 if the name is already used (case-insensitive) |
| `GET /groups/:id` | Group with `lessons[]` (lesson summaries, each with its `instructor` or `null`) |
| `PATCH /groups/:id` | `{ name, description? }` |
| `DELETE /groups/:id` | → `{ lessonsUngrouped }`. The lessons are kept, without a group |

### Instructors
| Method & path | Notes |
|---|---|
| `GET /instructors` | Query: `q`, `status` (ACTIVE/INACTIVE), `page`, `pageSize`. Each item includes `account` (ACTIVE / INVITED / NONE), `upcomingLessons` and `pendingSubmissions` |
| `GET /instructors/options` | For pickers |
| `POST /instructors` | `{ fullName, email, specialization?, bio?, status?, sendInvite? }` → 201. Returns 409 if the email is already in use |
| `GET /instructors/:id` | Profile with `lessons[]` and `submissions[]` (submission history) |
| `PATCH /instructors/:id` | Same body. Setting `INACTIVE` signs the instructor out and cancels their reminders |
| `DELETE /instructors/:id` | → `{ lessonsUnassigned, lessonsMovedToDraft }`. Lessons are kept |
| `POST /instructors/:id/invite` | Sends a new invitation; older links stop working. → `{ link }` so the admin can copy it. Returns 409 if the account is already active |

### Topic submissions
| Method & path | Notes |
|---|---|
| `GET /submissions` | Query: `q`, `status`, `lessonId`, `instructorId`, `page`, `pageSize`. Items needing attention come first |
| `GET /submissions/counts` | `{ PENDING, SUBMITTED, APPROVED, REVISION_REQUESTED, OVERDUE }` |
| `GET /submissions/:id` | Content and `events[]`: type, actor, comment, version, and a `snapshot` of each submitted version |
| `POST /submissions` | `{ lessonId, ...content }` records a topic on the instructor's behalf → 201. Returns 409 if the lesson isn't scheduled or the topic is already approved |
| `PATCH /submissions/:id` | Content: corrects submitted content (the instructor doesn't see an event for this) |
| `POST /submissions/:id/approve` | `{ comment? }`. Only for `SUBMITTED` |
| `POST /submissions/:id/request-revision` | `{ comment }` (required). For `SUBMITTED` or `APPROVED` |
| `DELETE /submissions/:id` | 204. Deletes the content and history. If the lesson is still scheduled, a fresh `PENDING` submission is opened |

### Notifications
| Method & path | Notes |
|---|---|
| `GET /notifications` | Query: `view` (scheduled/history/all), `status`, `type`, `instructorId`, `lessonId`, `page`, `pageSize`. The response also has `counts` per status |
| `GET /notifications/:id` | Item and `preview { to, from, replyTo, subject, text }` (rendered from the current data) |
| `POST /notifications` | Custom message: `{ instructorId, lessonId?, scheduledFor, subject, message }` → 201 |
| `PATCH /notifications/:id` | `{ scheduledFor?, subject?, message? }`. Scheduled emails only. A reminder must stay before the lesson starts. Subject and message can only be changed for custom messages. A rescheduled time stays fixed |
| `POST /notifications/:id/cancel` | Scheduled emails only |
| `POST /notifications/:id/retry` | Failed emails only (not invitations or password resets) |
| `DELETE /notifications/:id` | Removes the record from history. Returns 409 while it is still scheduled |

Types:
- `LESSON_ASSIGNED`
- `FIRST_REMINDER`
- `DEADLINE_REMINDER`
- `OVERDUE_NOTICE`
- `TOPIC_APPROVED`
- `REVISION_REQUESTED`
- `ACCOUNT_INVITE`
- `PASSWORD_RESET`
- `CUSTOM`
- `TEST`

Statuses:
- `SCHEDULED`
- `SENDING`
- `SENT`: accepted by the SMTP server.
- `LOGGED`: dev mode, not sent.
- `FAILED`
- `CANCELLED`: has a `cancelReason`. Reasons starting with "Auto:" were set by the system.

### Settings
| Method & path | Notes |
|---|---|
| `GET /settings` | Academy info, time zone, formats, `defaultDeadlineDays`, `firstReminderDays` (1–30), `deadlineReminderHours` (1–168), and the `sendOverdueNotice`, `notifyOnAssignment` and `notifyOnReview` toggles |
| `PATCH /settings` | The full settings object. Changing the timing reschedules all waiting reminders (except ones rescheduled by hand) |
| `GET /settings/email` | `{ mode: "smtp" \| "dev", configured, host, port, from, secure, problem }`. Credentials are never returned |
| `POST /settings/test-email` | `{ to }`. Sends immediately → the notification (`SENT`, `LOGGED` or `FAILED` with `lastError`) |
