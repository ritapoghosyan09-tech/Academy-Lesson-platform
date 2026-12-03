# Deploying Academy Lesson Assistant to Render

Everything happens in the browser: GitHub's website and the Render dashboard. You don't need a terminal.

## What gets created
| Where | What | Plan |
|---|---|---|
| Neon (neon.com) | PostgreSQL database `neondb` | Free (no card) |
| Render | Web service `academy-lesson-assistant` | Free (sleeps after 15 minutes without visitors) |

The database is on Neon because a Render account can have only one free Render database, and that one expires 30 days after creation.

## Environment variables
| Variable | Required | Value |
|---|---|---|
| `DATABASE_URL` | yes | Neon connection string (Neon → project → **Connect** → copy the `postgresql://…` link). It must point to a new, empty database |
| `ADMIN_NAME` | first start | The administrator's real name |
| `ADMIN_EMAIL` | first start | The administrator's real sign-in email |
| `ADMIN_PASSWORD` | first start | At least 10 characters. Only used to create the account on the very first start |
| `ACADEMY_NAME` | recommended | The academy's real name (shown in the app and in emails; editable later in Settings) |
| `NODE_ENV`, `NODE_VERSION` | set by `render.yaml` | Don't change them |
| `APP_URL` | no | Only for a custom domain. Otherwise the `…onrender.com` address is used |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | to send email | From your email provider. Until they are set, emails are logged and shown as "Logged (dev mode)", never sent |

## Steps
1. **Neon:** sign up at neon.com (for example "Continue with GitHub") → create a project named `academy-lesson-assistant`, PostgreSQL 17, the region closest to your users (e.g. AWS Europe (Frankfurt)) → **Connect** → copy the connection string.
2. **Render:** go to **New → Blueprint** → choose **academy-lesson-platform** → **Connect**.
3. Fill in `DATABASE_URL` (the Neon link), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ACADEMY_NAME`, then **Deploy Blueprint**.
4. Wait for **Live** (3–5 minutes). The service's **Logs** should contain:
   - `[migrate] created first admin account: <your email>`
   - `[migrate] Academy 2.4 set up (5 lesson(s) added)`
   - `[api] listening … (production)`
5. Open the `https://…onrender.com` address and sign in. Under **Groups → Academy 2.4** you should see the five lessons, all **Unassigned** and **Not scheduled**.
6. Optional, for safety: delete `ADMIN_PASSWORD` from the service's **Environment** tab. It's no longer used.
7. When you have the SMTP details, add them in **Environment**, save (Render redeploys), then go to **Settings → Email → Send test**.

## If something goes wrong
- **"This database already contains tables that were not created by this app":** the service is pointing at an old database. Nothing was changed. Use the connection string of a new, empty Neon database.
- **"APP_URL: required in production":** only happens outside Render or with a custom setup. Set `APP_URL` to the public https address.
- **Rolling back:** in Render, go to **Events → previous deploy → Rollback**. The migrations only add things, so the data stays intact.
