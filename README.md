# University Student Service Platform

---

Local Docker Compose prototype of a university student service platform.
Students sign in, browse, enroll, and drop courses. Advisors view rosters.
It runs on one machine and stands in for the cloud design in the report.

A blue dot on the diagram marks a part this prototype also runs: the Nginx
edge, the API, the cache, and the primary database.

![Architecture diagram. Blue dots mark parts that also run locally.](docs/diagram/architecture.png)

## Setup

---

Needs Docker with Compose v2, about 1 GB of disk space, and port 8080 free.
If 8080 is taken, change `WEB_PORT` in `.env`.

```bash
git clone https://github.com/Agrolax/cp400v-final-project.git
cd cp400v-final-project
cp .env.example .env
```

Replace each `CHANGE_ME` value in `.env` with a random string used only by
the local containers: `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, and `JWT_SECRET`.

```bash
docker compose up --build
docker compose ps
```

Open http://localhost:8080 after frontend, backend, db, and cache are healthy.

Local demo accounts, stored only in the local database:

| Role | Sign in with | Password |
|---|---|---|
| Student | `169045741` | `DemoPass123!` |
| Advisor | `advisor.demo@wlu.ca` | `DemoPass123!` |

## Checks

---

Set `B=http://localhost:8080`. These checks cover startup, communication
between services, sign-in, and stored data.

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

Expected: `ok`; ready with `"database":true`; `401` before sign-in; the
catalogue after sign-in; cache `MISS` then `HIT`; and `403` when a student
requests a roster.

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

Repeated failed logins return `401`, then `429`. Only the frontend publishes
a port, and host port 5432 stays closed. After the restart, sign in again and
repeat the enrollments call. The rows remain because `db_data` is a named
volume.

```bash
docker compose up -d --scale backend=3
for i in $(seq 1 10); do curl -s $B/api/health/whoami; echo; done
docker compose stop backend
docker compose start backend
```

Different hostnames show requests being distributed. Stopping the backend
makes `/api/*` return `502` while the site still loads.

## Stop

---

```bash
docker compose down
docker compose down -v
```

`down` keeps the database volume. `down -v` deletes it and runs the seed
scripts again on the next start.

## Limits

---

Implemented here: password hashing, role checks, one published port, an
internal data network, non-root containers, environment secrets, rate limits,
logs, and resource limits.

Proposed for the cloud design, and not built here: HTTPS, a standby database,
backups, object storage, and an external identity provider.

If startup says `set POSTGRES_DB in .env`, create `.env` first. If the demo
login fails, run `docker compose down -v` and start again.
