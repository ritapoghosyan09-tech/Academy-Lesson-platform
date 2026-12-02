# Deploying Academy Lesson Assistant to Render

Everything happens in the browser: GitHub's website and the Render dashboard. You don't need a terminal.

## What gets created
| Render resource | Name | Plan |
|---|---|---|
| PostgreSQL database (new, empty) | `academy-lesson-assistant-db` | free (expires 30 days after creation; upgrade or move it before then) |
| Web service | `academy-lesson-assistant` | free (sleeps after 15 minutes without visitors) |

The database name is different from the earlier version's (`academy-lessons-db`), so that database is never touched.

## Environment variables
| Variable | Required | Value |
|---|---|---|
| `ADMIN_NAME` | first start | The administrator's real name |
| `ADMIN_EMAIL` | first start | The administrator's real sign-in email |
| `ADMIN_PASSWORD` | first start | At least 10 characters. Only used to create the account on the very first start |
| `ACADEMY_NAME` | recommended | The academy's real name (shown in the app and in emails; editable later in Settings) |
| `NODE_ENV`, `NODE_VERSION`, `DATABASE_URL` | set by `render.yaml` | Don't change them |
| `APP_URL` | no | Only for a custom domain (for example `https://lessons.your-academy.am`). Otherwise the `…onrender.com` address is used |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | to send email | From your email provider. Until they are set, emails are logged and shown as "Logged (dev mode)", never sent |

## Steps
1. **GitHub:** create an empty private repository, for example `academy-lesson-assistant`. Then either let Claude push the code to it, or upload the project files through *Add file → Upload files* (never upload `.env` or `node_modules`).
2. **Render:** go to **New → Blueprint** → connect GitHub if asked → choose the repository → **Apply**.
3. When Render asks, enter `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ACADEMY_NAME`.
4. Wait for the deploy to show **Live**. The service's **Logs** should contain:
   - `[migrate] created first admin account: <your email>`
   - `[migrate] Academy 2.4 set up (5 lesson(s) added)`
   - `[api] listening … (production)`
5. Open the `https://…onrender.com` address and sign in. Under **Groups → Academy 2.4** you should see the five lessons, all **Unassigned** and **Not scheduled**.
6. Optional, for safety: delete `ADMIN_PASSWORD` from the service's **Environment** tab. It's no longer used.
7. When you have the SMTP details, add them in **Environment**, save (Render redeploys), then go to **Settings → Email → Send test**.

## If something goes wrong
- **"This database already contains tables that were not created by this app":** the service is pointing at an old database. Nothing was changed. Connect it to the new, empty `academy-lesson-assistant-db`.
- **"APP_URL: required in production":** only happens outside Render or with a custom setup. Set `APP_URL` to the public https address.
- **Rolling back:** in Render, go to **Events → previous deploy → Rollback**. The migrations only add things, so the data stays intact.
