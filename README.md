# University Student Service Platform — CP400V Final Project

A local prototype of a cloud architecture for a university student service
platform: students sign in, browse a course catalogue, enroll and drop courses,
and advisors view course rosters.

The prototype is **not a deployed cloud service**. It runs entirely on one
machine with Docker Compose and stands in for the architecture proposed in the
report. [`docs/diagram/architecture.png`](docs/diagram/architecture.png) shows
the full cloud design; the four boxes marked with a blue dot (Nginx edge, API
tier, cache, primary database) are the ones this prototype runs. Everything
else on the diagram is a managed cloud service described in the report and not
built here.

![Sign-in page of the prototype](docs/screenshots/login.png)

**Report draft (Google Doc — anyone with the link can edit):**
[CP400V Final Project — Report Draft](https://docs.google.com/document/d/19a4P_fGdMzh14cf5DP4aV_m63Ib0HOrKaB1uqCP5-0Y/edit)

That doc is a copy of [`docs/report/FULL-REPORT-DRAFT.md`](docs/report/FULL-REPORT-DRAFT.md)
for team editing and comments. The Markdown in `docs/report/` stays the source
of record: edit a section file there, re-run `python3 docs/report/assemble.py`,
and paste the regenerated draft into the doc when it changes materially.

---

## 1. What is in this repository

| Path | What it is |
|---|---|
| `docker-compose.yml` | The four-container stack and all runtime hardening |
| `frontend/` | Nginx edge container: static site, reverse proxy, rate limiting, security headers |
| `backend/` | Node.js API container: authentication, catalogue, enrollment |
| `db/init/` | Database schema, seed data and least-privilege grants |
| `docs/diagram/` | Architecture diagram (`architecture.svg` is the source, `architecture.png` the export, `.mmd` files are Mermaid sketches) |
| `docs/PROTOTYPE-DEMO-SCRIPT.md` | Shot list and narration for the live prototype segment of the video |
| `docs/report/` | Report sections, plus the assembled `FULL-REPORT-DRAFT.md` |
| `docs/TEAM-PLAN.md` | Who writes what, and the demonstration video plan |
| `docs/TEAM-MESSAGE.md` | Ready-to-send summary for the team |
| `.env.example` | Environment template — copy to `.env` and fill in |

No credentials are committed. `.env` is git-ignored; `.env.example` contains
only placeholders.

---

## 2. Requirements

* Docker Desktop (or Docker Engine) with Compose v2 — `docker compose version`
* About 1 GB of free disk space for the images
* Port **8080** free on the host (change `WEB_PORT` in `.env` if it is not)

Nothing else. There is no Node.js, PostgreSQL or Redis install on the host:
everything runs in containers.

---

## 3. Setup

```bash
git clone https://github.com/Agrolax/cp400v-final-project.git
cd cp400v-final-project

# 1. Create your local environment file from the template
cp .env.example .env
```

Now open `.env` and replace every `CHANGE_ME` value. Any strong random string
works — these are local-only container credentials. To generate them:

```bash
openssl rand -base64 36 | tr -d '/+=' | cut -c1-40
```

You need three values: `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` and `JWT_SECRET`.

```bash
# 2. Build the images and start the stack
docker compose up --build
```

First run takes a few minutes while the base images download. The stack is
ready when all four services report healthy:

```bash
docker compose ps
```

Expected:

```
NAME                                  SERVICE    STATUS
cp400v-student-service-backend-1      backend    Up (healthy)
cp400v-student-service-cache-1        cache      Up (healthy)
cp400v-student-service-db-1           db         Up (healthy)
cp400v-student-service-frontend-1     frontend   Up (healthy)
```

Open **http://localhost:8080**.

### Demonstration accounts

These exist only inside the local database, created by `db/init/02-seed.sql`.
They are not credentials for any real system.

| Role | Sign in with | Password |
|---|---|---|
| Student | `169045741` | `DemoPass123!` |
| Advisor | `advisor.demo@wlu.ca` | `DemoPass123!` |

---

## 4. Verification

Each step below can be run from a terminal and is what the demonstration video
walks through. `$B` is the base URL.

```bash
B=http://localhost:8080
```

### 4.1 The three tiers are up and talking to each other

```bash
curl $B/healthz                  # edge tier, answered by Nginx itself
curl $B/api/health/ready         # backend tier; "database":true proves the data tier
```

Expected: `ok`, then `{"status":"ready","checks":{"database":true,"cache":true}}`.

### 4.2 Authentication is required

```bash
curl -i $B/api/courses           # no token
```

Expected: `401 Unauthorized`. Now sign in and keep the token:

```bash
TOKEN=$(curl -s -X POST $B/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"169045741","password":"DemoPass123!"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

curl -s $B/api/courses -H "Authorization: Bearer $TOKEN"
```

### 4.3 The cache is working

```bash
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache   # MISS
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache   # HIT
```

### 4.4 Authorisation is enforced by role

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  $B/api/enrollments/roster/CP400V -H "Authorization: Bearer $TOKEN"
```

Expected: `403` — the student token is valid but lacks the advisor role.
Signing in as the advisor and repeating the call returns the roster.

The reverse also holds: enroll and drop are student-only, so an advisor token
gets `403` from `POST /api/enrollments`. In the web UI, advisors see a
**Students** button on each course instead of **Enroll**; it opens that
course's roster.

### 4.5 Rate limiting is in effect

```bash
for i in $(seq 1 10); do
  curl -s -o /dev/null -w '%{http_code} ' -X POST $B/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"identifier":"nobody@example.com","password":"Whatever123"}'
done; echo
```

Expected: a couple of `401`s, then `429`s as the edge limiter engages.

### 4.6 The database is not reachable from the host

```bash
docker compose ps          # only the frontend publishes a port
nc -z -G 2 localhost 5432  # fails: the data network is internal
```

### 4.7 The application role is least-privilege

```bash
docker compose exec db psql -U postgres -d studentdb \
  -c "SELECT usename FROM pg_stat_activity WHERE datname='studentdb';"
```

The API connects as `app_user`, not `postgres`. That role cannot create, alter
or drop objects, and cannot delete from `audit_log`.

### 4.8 Data persists across a restart

```bash
curl -s $B/api/enrollments/me -H "Authorization: Bearer $TOKEN"
docker compose down          # containers removed, named volume kept
docker compose up -d
# sign in again, then:
curl -s $B/api/enrollments/me -H "Authorization: Bearer $NEW_TOKEN"
```

The enrollments are still there, because `db_data` is a named volume.

### 4.9 The backend tier scales horizontally

```bash
docker compose up -d --scale backend=3
for i in $(seq 1 10); do curl -s $B/api/health/whoami; echo; done
```

Different container hostnames come back: the edge tier is distributing
requests. The **Diagnostics → Probe backend instances** button in the web UI
does the same thing and shows the tally.

### 4.10 Failure scenarios

| Scenario | Command | Expected |
|---|---|---|
| One backend replica fails | `docker stop cp400v-student-service-backend-2` | Requests keep returning `200` from the surviving replicas |
| Whole backend tier fails | `docker compose stop backend` | `/api/*` returns `502` with the Nginx maintenance page; the static site still loads |
| Cache fails | `docker compose stop cache` | Catalogue still returns `200`; readiness reports `"cache":false` but stays `ready` |
| Database fails | `docker compose stop db` | Readiness returns `503`; **liveness still passes**, so containers are not restart-looped |
| Host/node fails | — | Written analysis only; see the report |

Restart anything you stopped with `docker compose start <service>`.

---

## 5. Stopping and cleaning up

```bash
docker compose down            # stop and remove containers, keep the data
docker compose down -v         # also delete the database volume (full reset)
```

A full reset is the way to re-run the seed scripts: they only execute when the
volume is first created.

---

## 6. Security controls implemented here

These are real in the prototype, not proposals. The report distinguishes them
from the controls that are proposed for a cloud deployment.

* **Authentication** — bcrypt password hashing (cost 12); signed, expiring
  session tokens; identical response for an unknown account and a wrong
  password, so accounts cannot be enumerated.
* **Authorisation** — role checks in the API: rosters are advisor-only, and
  enroll/drop are student-only.
* **Network exposure** — only the edge container publishes a port. The database
  and cache sit on an `internal: true` network with no route to or from the
  internet.
* **Container privileges** — every container runs as a non-root user, with
  `no-new-privileges`, all Linux capabilities dropped (Postgres keeps only the
  five its entrypoint needs), and read-only root filesystems where the image
  allows it.
* **Secrets** — supplied through the environment, never baked into an image or
  committed. `.env` is git-ignored.
* **Database privileges** — the API connects as `app_user`, which has no DDL
  rights and append-only access to the audit table.
* **Input handling** — every query is parameterised; request bodies are schema
  validated and size-capped.
* **Rate limiting** — at the Nginx edge and again in the application, with a
  tighter limit on login.
* **Response headers** — strict Content-Security-Policy, `nosniff`,
  `X-Frame-Options: DENY`, no server version advertised.
* **Logging** — structured JSON logs with credentials and tokens redacted, plus
  an append-only `audit_log` table for logins and enrollment changes.
* **Resource isolation** — CPU and memory limits on every container.

### Known limitations of the prototype

Stated plainly, because the evaluation asks for them:

* **No TLS.** The prototype serves plain HTTP on `localhost`. TLS termination,
  WAF and CDN are proposed, not implemented.
* **DNS round-robin, not health-aware load balancing.** Nginx open source
  cannot re-resolve names inside an `upstream` block, so the config resolves the
  backend name per request to make `--scale` work. The trade-off is explained in
  `frontend/nginx.conf`.
* **Single database instance.** No replication, standby or read replica.
* **Session token is held in browser memory**, so a page reload signs you out.
  This avoids `localStorage` token theft; the cloud design uses an HttpOnly
  cookie instead.
* **No object storage, no backups, no external identity provider.**
* **Compose is not an orchestrator.** It restarts containers but does not
  reschedule them onto another node, which is why the host-failure scenario is
  analysed in writing rather than tested.

---

## 7. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `set POSTGRES_DB in .env` on startup | `.env` is missing. Run `cp .env.example .env` and fill in the values. |
| Port 8080 already in use | Change `WEB_PORT` in `.env`, then `docker compose up -d`. |
| Login fails with correct password | The volume was created before the seed was patched. Run `docker compose down -v` and start again. |
| `frontend` restarting | Check `docker compose logs frontend`. The image runs Nginx as a non-root user on port 8080. |
| Backend unhealthy | `docker compose logs backend`. Usually a missing environment variable, named in the error. |
| Changes to `db/init/*` seem ignored | Those scripts run only on first volume creation. `docker compose down -v` to re-run them. |
