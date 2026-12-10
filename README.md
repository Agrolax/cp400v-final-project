# University Student Service Platform

---

A local prototype of a cloud design for a university student service platform.
Students sign in, browse courses, enroll, and drop courses. Advisors view the
students enrolled in a course.

The prototype runs on one machine with Docker Compose. It stands in for the
cloud design in the report. It is not a deployed cloud service.

The diagram below is the full cloud design. A blue dot marks a part that this
prototype also runs: the Nginx edge, the API, the cache, and the primary
database. Everything else on the diagram is a managed cloud service described
in the report.

![Cloud architecture diagram. Blue dots mark the parts that also run in the local prototype.](docs/diagram/architecture.png)

![Sign-in page of the prototype](docs/screenshots/login.png)

Report draft, editable by anyone with the link:
[CP400V Final Project report draft](https://docs.google.com/document/d/19a4P_fGdMzh14cf5DP4aV_m63Ib0HOrKaB1uqCP5-0Y/edit)

The Markdown files in `docs/report/` are the source of record. Edit a section
file there, run `python3 docs/report/assemble.py`, and paste the regenerated
draft into the document when it changes.

## Contents

---

| Path | What it is |
|---|---|
| `docker-compose.yml` | The four containers and their runtime settings |
| `frontend/` | Nginx edge: the site, the API proxy, rate limits, and security headers |
| `backend/` | Node.js API: sign-in, course catalogue, and enrollment |
| `db/init/` | Database schema, demo data, and database permissions |
| `docs/diagram/` | Architecture diagram. `architecture.svg` is the source, `architecture.png` is the export, and the `.mmd` files are Mermaid sketches |
| `docs/screenshots/login.png` | Sign-in page of the running prototype |
| `docs/PROTOTYPE-DEMO-SCRIPT.md` | Steps and narration for the prototype demo |
| `docs/report/` | Report sections and the assembled `FULL-REPORT-DRAFT.md` |
| `docs/TEAM-PLAN.md` | Work split and video plan |
| `docs/TEAM-MESSAGE.md` | Summary written for the team |
| `.env.example` | Environment template. Copy it to `.env` and fill in the values |

No credentials are committed. `.env` is git-ignored. `.env.example` contains
placeholders only.

## Requirements

---

* Docker Desktop, or Docker Engine, with Compose v2. Check with `docker compose version`.
* About 1 GB of free disk space for the images.
* Port **8080** free on the host. If it is not free, change `WEB_PORT` in `.env`.

Node.js, PostgreSQL, and Redis do not need to be installed on the host.
Everything runs in containers.

## Setup

---

```bash
git clone https://github.com/Agrolax/cp400v-final-project.git
cd cp400v-final-project
cp .env.example .env
```

Open `.env` and replace every `CHANGE_ME` value. Any strong random string
works. These credentials are used only by the local containers. To generate
them:

```bash
openssl rand -base64 36 | tr -d '/+=' | cut -c1-40
```

Set three values: `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, and `JWT_SECRET`.

```bash
docker compose up --build
```

The first run takes a few minutes while the base images download. The stack is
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

### Demo accounts

These accounts exist only in the local database. They are created by
`db/init/02-seed.sql`. They are not credentials for any real system.

| Role | Sign in with | Password |
|---|---|---|
| Student | `169045741` | `DemoPass123!` |
| Advisor | `advisor.demo@wlu.ca` | `DemoPass123!` |

## Checks

---

Each step below can be run from a terminal. The demonstration video walks
through the same checks. `$B` is the base URL.

```bash
B=http://localhost:8080
```

### Health

```bash
curl $B/healthz                  # edge, answered by Nginx itself
curl $B/api/health/ready         # API; "database":true shows the database is reachable
```

Expected: `ok`, then `{"status":"ready","checks":{"database":true,"cache":true}}`.

### Sign-in required

```bash
curl -i $B/api/courses           # no token
```

Expected: `401 Unauthorized`. Sign in and keep the token:

```bash
TOKEN=$(curl -s -X POST $B/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"169045741","password":"DemoPass123!"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

curl -s $B/api/courses -H "Authorization: Bearer $TOKEN"
```

### Cache

```bash
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache   # MISS
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache   # HIT
```

### Role checks

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  $B/api/enrollments/roster/CP400V -H "Authorization: Bearer $TOKEN"
```

Expected: `403`. The student token is valid and does not have the advisor
role. Signing in as the advisor and repeating the call returns the roster.

The reverse also holds. Enroll and drop are student-only, so an advisor token
gets `403` from `POST /api/enrollments`. In the web UI, advisors see a
**Students** button on each course instead of **Enroll**. It opens that
course's roster.

### Rate limits

```bash
for i in $(seq 1 10); do
  curl -s -o /dev/null -w '%{http_code} ' -X POST $B/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"identifier":"nobody@example.com","password":"Whatever123"}'
done; echo
```

Expected: a couple of `401` responses, then `429` responses as the edge limit
takes effect.

### Database access

```bash
docker compose ps          # only the frontend publishes a port
nc -z -G 2 localhost 5432  # fails: the data network is internal
```

### Database permissions

```bash
docker compose exec db psql -U postgres -d studentdb \
  -c "SELECT usename FROM pg_stat_activity WHERE datname='studentdb';"
```

The API connects as `app_user`, not `postgres`. That role cannot create,
alter, or drop objects, and cannot delete from `audit_log`.

### Data persistence

```bash
curl -s $B/api/enrollments/me -H "Authorization: Bearer $TOKEN"
docker compose down          # containers removed, named volume kept
docker compose up -d
# sign in again, then:
curl -s $B/api/enrollments/me -H "Authorization: Bearer $NEW_TOKEN"
```

The enrollments are still there, because `db_data` is a named volume.

### Scaling

```bash
docker compose up -d --scale backend=3
for i in $(seq 1 10); do curl -s $B/api/health/whoami; echo; done
```

Different container hostnames come back, which shows the edge is distributing
requests. The **Diagnostics → Probe backend instances** button in the web UI
does the same thing and shows the count.

### Failures

| Scenario | Command | Expected |
|---|---|---|
| One backend replica fails | `docker stop cp400v-student-service-backend-2` | Requests keep returning `200` from the surviving replicas |
| Whole backend fails | `docker compose stop backend` | `/api/*` returns `502` with the Nginx maintenance page; the static site still loads |
| Cache fails | `docker compose stop cache` | Catalogue still returns `200`; readiness reports `"cache":false` and stays `ready` |
| Database fails | `docker compose stop db` | Readiness returns `503`; **liveness still passes**, so containers are not restarted in a loop |
| Host fails | — | Written analysis only; see the report |

Restart anything you stopped with `docker compose start <service>`.

## Stop and reset

---

```bash
docker compose down            # stop and remove containers, keep the data
docker compose down -v         # also delete the database volume
```

A full reset is the way to run the seed scripts again. They execute only when
the volume is first created.

## Security

---

These controls are real in the prototype. The report separates them from the
controls proposed for a cloud deployment.

* **Sign-in.** Passwords are hashed with bcrypt (cost 12). Session tokens are
  signed and expire. An unknown account and a wrong password get the same
  response, so accounts cannot be discovered by comparing errors.
* **Roles.** The API checks the role. Rosters are advisor-only. Enroll and
  drop are student-only.
* **Network.** Only the edge container publishes a port. The database and
  cache sit on an internal network with no route to or from the internet.
* **Containers.** Every container runs as a non-root user, with
  `no-new-privileges`, Linux capabilities dropped (Postgres keeps only the
  five its startup needs), and a read-only root filesystem where the image
  allows it.
* **Secrets.** Supplied through the environment, never baked into an image or
  committed. `.env` is git-ignored.
* **Database permissions.** The API connects as `app_user`, which cannot
  change the schema and can only add to the audit table.
* **Input.** Every query is parameterised. Request bodies are checked against
  a schema and have a size limit.
* **Rate limits.** Applied at the Nginx edge and again in the application,
  with a tighter limit on login.
* **Response headers.** A strict Content-Security-Policy, `nosniff`,
  `X-Frame-Options: DENY`, and no server version in the response.
* **Logging.** Structured JSON logs with credentials and tokens removed, plus
  an append-only `audit_log` table for logins and enrollment changes.
* **Resource limits.** CPU and memory limits on every container.

### Limitations

* **No HTTPS.** The prototype serves plain HTTP on `localhost`. HTTPS, a web
  application firewall, and a CDN are proposed and not implemented.
* **DNS round-robin.** Nginx open source cannot look up names again inside an
  `upstream` block, so the config looks up the backend name on each request
  to make `--scale` work. The trade-off is explained in `frontend/nginx.conf`.
* **One database.** There is no standby and no read replica.
* **Session token stays in browser memory**, so a page reload signs you out.
  This avoids storing the token in `localStorage`. The cloud design uses an
  HttpOnly cookie instead.
* **No object storage, no backups, and no external identity provider.**
* **Compose is not an orchestrator.** It restarts containers and does not move
  them to another machine, which is why host failure is analysed in writing
  rather than tested.

## Troubleshooting

---

| Symptom | Cause and fix |
|---|---|
| `set POSTGRES_DB in .env` on startup | `.env` is missing. Run `cp .env.example .env` and fill in the values. |
| Port 8080 already in use | Change `WEB_PORT` in `.env`, then `docker compose up -d`. |
| Login fails with the correct password | The volume was created before the seed data changed. Run `docker compose down -v` and start again. |
| `frontend` keeps restarting | Check `docker compose logs frontend`. The image runs Nginx as a non-root user on port 8080. |
| Backend unhealthy | Check `docker compose logs backend`. A missing environment variable is usually named in the error. |
| Changes to `db/init/*` seem ignored | Those scripts run only when the volume is first created. Run `docker compose down -v` to run them again. |
