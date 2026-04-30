# MEL Task Manager

A self-contained task-management web app for the MEL (Monitoring, Evaluation & Learning) unit, with role-based access control across a four-level reporting hierarchy.

**Stack:** Node.js · Express · SQLite (better-sqlite3) · bcryptjs · express-session · vanilla HTML/CSS/JS

---

## Features

- **Sections → Components → Tasks** taxonomy. Five sections seeded; admin can add more.
- **Tasks** with title, description, section, component, owner, assigned date, expected completion date, status (Not Started / In Progress / Completed / Delayed / On Hold), priority (Low / Medium / High), and remarks.
- **Eleven team members seeded** at four levels:
  - **L1** Akash (Sr Manager / Admin)
  - **L2** Sammruddhi (Deputy Manager) → reports to Akash
  - **L3** Alim, Saeed, Ashwin, Eshita (Asst Managers) → report to Sammruddhi
  - **L4** Ashish, Rohit, Soham, Shubhangi, Sanket (Officers) → distributed across L3 supervisors
- **Role-based access:**
  - Admin / L1 — full control over everything
  - L2 / L3 — see and manage own tasks plus tasks of everyone reporting to them (recursive)
  - L4 — see only own tasks; can update status & remarks only
- **Dashboard** with KPIs, by-status / by-section / by-owner charts, and a filtered task list. Filters: section, component, owner, status, priority, level, supervisor, date range.
- **Admin user management:** create accounts, set login ID, set password, reset password, activate / deactivate, change level / supervisor / admin flag, view last-login timestamps.
- **Session-based login** with httpOnly cookies, password hashing via bcryptjs (same algorithm as bcrypt; pure-JS for portability).

---

## Project structure

```
mel-task-manager/
├── server.js                  # Express entry point
├── package.json
├── .env.example               # Copy to .env and edit
├── .gitignore
├── README.md
├── db/
│   ├── init.js                # Schema + seed data (idempotent)
│   ├── index.js               # Shared DB connection
│   └── mel.db                 # Created on first run
├── middleware/
│   └── auth.js                # requireLogin, requireAdmin, getVisibleUserIds
├── routes/
│   ├── auth.js                # /api/auth — login, logout, me, change-password
│   ├── users.js               # /api/users — CRUD, activate, reset-password
│   ├── sections.js            # /api/sections — CRUD + nested components
│   ├── components.js          # /api/components — edit / delete components
│   ├── tasks.js               # /api/tasks — CRUD with permission scoping
│   └── dashboard.js           # /api/dashboard — aggregated stats + filtered tasks
└── public/
    ├── index.html             # Redirects to /login.html
    ├── login.html
    ├── css/styles.css
    ├── js/
    │   ├── api.js             # Fetch wrapper, modal, toast, top nav
    │   ├── dashboard.js
    │   ├── tasks.js
    │   ├── sections.js
    │   └── members.js
    └── pages/
        ├── dashboard.html
        ├── tasks.html
        ├── sections.html
        └── members.html
```

---

## Local setup (for development or testing)

You need **Node.js 18 or newer**. Verify with `node -v`.

```bash
# 1. Install dependencies
npm install

# 2. Create your env file
cp .env.example .env
# Edit .env — at minimum, set a long random SESSION_SECRET.
# Generate one with:  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Initialise the database (creates db/mel.db with schema + seed users)
npm run init-db

# 4. Start the server
npm start
```

Visit **http://localhost:3000** and sign in:

| Login ID    | Default password | Role                        |
|-------------|------------------|-----------------------------|
| `akash`     | `ChangeMe@123`   | L1 / Sr Manager / Admin     |
| `sammruddhi`| `ChangeMe@123`   | L2 / Deputy Manager         |
| `alim` `saeed` `ashwin` `eshita` | `ChangeMe@123` | L3 / Asst Manager |
| `ashish` `rohit` `soham` `shubhangi` `sanket` | `ChangeMe@123` | L4 / Officer |

> **Change every default password immediately after first login.** Use the **Password** button in the top-right of any page, or as admin go to **Team Members → Edit → Reset Password**.

---

## Default workflow

1. **Sign in as `akash`** (admin).
2. **Change your password** (Password button → top right).
3. Open **Team Members** → review the seeded users, change passwords / supervisors as required, deactivate any unused accounts.
4. Open **Sections** → review the five seeded sections, add components under each (e.g. under "MIS and Tech": *Database*, *Dashboards*, *Reports*; under "Research and Evaluation": *Baseline Studies*, *Endline Studies*, …).
5. Open **Tasks** → click **+ New Task** and assign work to team members.
6. Open **Dashboard** any time for an at-a-glance overview with filters.

Each member can sign in with their own `Login ID` (their first name in lowercase) and the default password, then change it.

---

## API reference (summary)

All endpoints expect/return JSON. Authentication is via session cookie set by `POST /api/auth/login`.

### Auth
- `POST /api/auth/login` — body `{ login_id, password }`
- `POST /api/auth/logout`
- `GET  /api/auth/me`
- `POST /api/auth/change-password` — body `{ current_password, new_password }`

### Users (admin-gated where indicated)
- `GET  /api/users` — list users visible to current user
- `POST /api/users` *(admin)* — create user
- `PUT  /api/users/:id` *(admin)* — edit name / designation / level / supervisor / email / is_admin
- `POST /api/users/:id/activate` *(admin)* — body `{ active: true|false }`
- `POST /api/users/:id/reset-password` *(admin)* — body `{ new_password }`

### Sections / Components (admin-gated for writes)
- `GET  /api/sections`
- `POST /api/sections`
- `PUT  /api/sections/:id`
- `DELETE /api/sections/:id`
- `GET  /api/sections/:id/components`
- `POST /api/sections/:id/components`
- `PUT  /api/components/:id`
- `DELETE /api/components/:id`

### Tasks (permission-scoped per row)
- `GET  /api/tasks?section_id=&component_id=&owner_id=&status=&priority=&start_date=&end_date=&supervisor_id=&level=`
- `GET  /api/tasks/:id`
- `POST /api/tasks` — admin or any L1–L3 user (must own or supervise the chosen owner)
- `PUT  /api/tasks/:id` — admin / supervisor: full edit; task owner: status & remarks only
- `DELETE /api/tasks/:id` — admin or supervisor of the owner

### Dashboard
- `GET /api/dashboard?<same filters as /api/tasks>` → `{ summary, by_status, by_section, by_owner, tasks }`

---

## Deploying on a real server (recommended hosts)

### Important: GoDaddy and Node.js

> **Heads-up about GoDaddy.** A standard GoDaddy "Web Hosting" / cPanel / "HTML-based" plan **does not run Node.js**. Those plans serve static HTML/PHP and cannot run an Express server, so this app will not work there as-is.
>
> You have three real options:

#### Option A — Node.js-capable host (simplest, recommended)
Run the entire app on a host that supports Node.js. Some that work out-of-the-box and have free or cheap tiers:

- **Render.com** (free tier, very easy) — push to GitHub, point Render at the repo, it auto-detects `npm start`.
- **Railway.app** — similar developer experience.
- **Fly.io** — free allowance, slightly more configuration.
- **DigitalOcean App Platform / Droplet** ($4–6/mo).
- **GoDaddy VPS or Dedicated Server** — these *do* support Node.js (you SSH in and run it like a Linux server).
- **GoDaddy "Web Hosting Plus" / Business plans with Node.js support** (check the plan specs — some cPanel installs include "Setup Node.js App").

You can keep your `yourdomain.com` registered with GoDaddy and just point the **DNS** at any of the above by adding an `A` record (or `CNAME`) in GoDaddy's DNS manager. The site still appears at your GoDaddy-purchased domain.

#### Option B — Subdomain split
Keep your existing GoDaddy HTML site and host *only this app* on a subdomain like `tasks.yourdomain.com`. Point that subdomain's DNS to a Node host (Render, Railway, etc.). Your main site stays untouched.

#### Option C — cPanel "Setup Node.js App" (if your GoDaddy plan supports it)
If your GoDaddy cPanel has the **Setup Node.js App** icon (some Linux Hosting and Business plans do), you can run this app there:

1. Upload all files (excluding `node_modules`) via cPanel File Manager or FTP.
2. In cPanel → **Setup Node.js App** → Create Application:
   - Node.js version: **18.x or newer**
   - Application root: the folder you uploaded to (e.g. `mel-task-manager`)
   - Application URL: your domain or subdomain
   - Application startup file: `server.js`
3. Click **Run NPM Install** in the cPanel Node.js App page (this compiles `better-sqlite3` against the host's Node).
4. Add environment variables: `SESSION_SECRET`, `NODE_ENV=production`.
5. Click **Restart**.
6. From SSH or the cPanel terminal, run once: `npm run init-db`.

If cPanel doesn't have **Setup Node.js App**, you cannot run this app on that plan — use Option A or upgrade to a VPS.

---

## Production deployment checklist

1. **Set a strong session secret** in `.env`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
2. **Set `NODE_ENV=production`** so cookies are flagged secure.
3. **Use HTTPS.** All real hosts (Render, Railway, Fly, DO App Platform) provide HTTPS by default. If you self-host, get a free Let's Encrypt certificate via Caddy or nginx.
4. **Change every seeded user's password.**
5. **Take backups of `db/mel.db`** — that single SQLite file is your entire database. A nightly `cp db/mel.db backups/mel-$(date +%F).db` is enough for most teams.
6. **Run as a service** so it restarts after reboots:
   - On a VPS: use `pm2 start server.js --name mel` and `pm2 save && pm2 startup`.
   - On Render/Railway/Fly: handled automatically.
7. **Reverse proxy:** if running on a VPS, put nginx or Caddy in front of `localhost:3000` and terminate TLS there.

### Sample nginx reverse-proxy snippet
```nginx
server {
  listen 443 ssl http2;
  server_name tasks.yourdomain.com;
  ssl_certificate     /etc/letsencrypt/live/tasks.yourdomain.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/tasks.yourdomain.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For  $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
  }
}
```

---

## Backup & restore

Everything lives in two SQLite files inside `db/`:

| File              | Contents                          |
|-------------------|-----------------------------------|
| `db/mel.db`       | Users, sections, components, tasks |
| `db/sessions.sqlite` | Active login sessions (safe to delete; just logs everyone out) |

To back up: copy `db/mel.db` to a safe location.
To restore: stop the server, replace `db/mel.db` with a known-good backup, restart.

---

## Security notes

- Passwords are stored as bcrypt hashes (cost 10). Plaintext passwords are never stored or logged.
- Session cookies are `httpOnly`, `sameSite=lax`, and `secure` in production.
- Every authenticated request re-reads the user record so deactivating a user invalidates them on their next request.
- Permission checks are server-side; the client UI hides controls but the API enforces all rules independently.
- All user input passed to SQLite is bound via prepared statements — no string concatenation in queries.

---

## License

Internal use by the MEL unit. Adapt freely for your team.
