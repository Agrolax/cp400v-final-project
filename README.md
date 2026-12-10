# University Student Service Platform

![Sign-in page of the University Student Service Platform](docs/screenshots/login.png)

A local Docker Compose prototype of a university student service platform. It runs on one machine and stands in for the cloud design in the report.

- **Students** sign in, browse, enroll in, and drop courses.
- **Advisors** view course rosters.

## Contents

- [Architecture](#architecture)
- [Setup](#setup)
- [Checks](#checks)
- [Stop](#stop)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)

## Architecture

A blue dot on the diagram marks a part this prototype also runs:

| Part | Runs here as |
|---|---|
| Edge | Nginx (`frontend`) |
| API | Node.js / Express (`backend`) |
| Cache | Redis (`cache`) |
| Primary database | PostgreSQL (`db`) |

![Architecture diagram. Blue dots mark parts that also run locally.](docs/diagram/architecture.png)

## Setup

**You need:** Docker with Compose v2, about 1 GB of disk space, and port `8080` free. If `8080` is taken, change `WEB_PORT` in `.env`.

**1. Clone and create `.env`**

```bash
git clone https://github.com/Agrolax/cp400v-final-project.git
cd cp400v-final-project
cp .env.example .env
```

**2. Set the secrets.** Replace each `CHANGE_ME` value in `.env` with a random string used only by the local containers:

- `POSTGRES_PASSWORD`
- `APP_DB_PASSWORD`
- `JWT_SECRET`

**3. Start it**

```bash
docker compose up --build
docker compose ps
```

**4. Open** http://localhost:8080 once `frontend`, `backend`, `db`, and `cache` are healthy.

### Demo accounts

Stored only in the local database.

| Role | Sign in with | Password |
|---|---|---|
| Student | `169045741` | `DemoPass123!` |
| Advisor | `advisor.demo@wlu.ca` | `DemoPass123!` |

## Checks

These cover startup, communication between services, sign-in, and stored data. Start by setting:

```bash
B=http://localhost:8080
```

### 1. Health, sign-in, roles, and cache

```bash
curl $B/healthz
curl $B/api/health/ready
curl -i $B/api/courses
TOKEN=$(curl -s -X POST $B/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"169045741","password":"DemoPass123!"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s $B/api/courses -H "Authorization: Bearer $TOKEN"
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache
curl -sI $B/api/courses -H "Authorization: Bearer $TOKEN" | grep -i x-cache
curl -s -o /dev/null -w '%{http_code}\n' \
  $B/api/enrollments/roster/CP400V -H "Authorization: Bearer $TOKEN"
```

**Expected:**

- `ok`
- Ready with `"database":true`
- `401` before sign-in
- The catalogue after sign-in
- Cache `MISS`, then `HIT`
- `403` when a student requests a roster

### 2. Rate limits, network isolation, and persistence

```bash
for i in $(seq 1 10); do
  curl -s -o /dev/null -w '%{http_code} ' -X POST $B/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"identifier":"nobody@example.com","password":"Whatever123"}'
done; echo
docker compose ps
nc -z -G 2 localhost 5432
curl -s $B/api/enrollments/me -H "Authorization: Bearer $TOKEN"
docker compose down && docker compose up -d
```

**Expected:**

- Repeated failed logins return `401`, then `429`.
- Only the frontend publishes a port, and host port `5432` stays closed.
- After the restart, sign in again and repeat the enrollments call. The rows remain because `db_data` is a named volume.

### 3. Scaling and failure

```bash
docker compose up -d --scale backend=3
for i in $(seq 1 10); do curl -s $B/api/health/whoami; echo; done
docker compose stop backend
docker compose start backend
```

**Expected:**

- Different hostnames show requests being distributed.
- Stopping the backend makes `/api/*` return `502` while the site still loads.

## Stop

```bash
docker compose down      # keeps the database volume
docker compose down -v   # deletes it and reruns the seed scripts on next start
```

## Limits

| Implemented here | Proposed for the cloud design, not built here |
|---|---|
| Password hashing | HTTPS |
| Role checks | A standby database |
| One published port | Backups |
| An internal data network | Object storage |
| Non-root containers | An external identity provider |
| Environment secrets | |
| Rate limits | |
| Logs | |
| Resource limits | |

## Troubleshooting

- **Startup says `set POSTGRES_DB in .env`:** create `.env` first.
- **Demo login fails:** run `docker compose down -v` and start again.
