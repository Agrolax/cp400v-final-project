# Phase 4 — Scalability and Failure Analysis  *(1–2 pages · 6 marks)*

> **Status: FINAL DRAFT.** Every claim was checked against the prototype source
> on 9 December 2026 (`frontend/nginx.conf`, `backend/src`, `db/init`,
> `docker-compose.yml`). Observed results are from the runs on 6 December.
> Re-run README §4.9–4.10 before submitting.

*Implemented* means the behaviour exists in the prototype; *proposed* means it
exists only in the cloud design.

---

## Scenario 1 — Traffic increases by 10×

**Expected impact.** The first pressure point is the API tier and, behind it, the
database connection pool. Each replica holds up to 10 pooled connections, so
replica count and the database's connection limit are coupled: adding replicas
without raising that limit moves the failure instead of removing it. Latency
climbs, the pool saturates and requests queue. The first error a student sees may
be a `429`: both prototype rate limiters are keyed on client IP (Nginx at 10
requests per second, the API at 120 per minute), so students behind one shared
campus address would be throttled as a single client.

**Response (proposed).** Horizontal autoscaling on CPU and request concurrency,
which the stateless API tier allows, with pre-scaling before the registration
window because the peak is scheduled. The catalogue cache absorbs the read-heavy
share (20:1 by assumption), so 10× the requests is not 10× the database load. A
read replica takes roster and reporting queries. Rate limits move from per-IP to
per-authenticated-student.

**Observed (implemented).** `docker compose up -d --scale backend=3` started
three replicas, and ten requests to `/api/health/whoami` were answered by three
distinct container hostnames. Repeated catalogue requests returned
`X-Cache: HIT`, so a cache hit does not touch the database.

**Limitations.** Autoscaling lags by about a minute (our estimate), so
a spike arriving in seconds is absorbed by headroom paid for in advance. Writes do
not scale horizontally: all enrollments go to one primary, and each takes a row
lock on its course to prevent double-booking, so a burst for one popular course
is processed one request at a time. Beyond that ceiling the options are sharding
by term or faculty, or queuing enrollments for asynchronous processing. Both add
complexity we judged unnecessary at 12,000 students.

---

## Scenario 2 — A backend instance fails

**Expected impact.** In the proposed design, near zero: the balancer stops
routing to the failed instance and the orchestrator replaces it. Requests in
flight on it fail and can be retried; a retried enrollment cannot create a
duplicate because the database enforces `UNIQUE (student_id, course_id)`.
Capacity drops by 1/N until replacement, which matters only when N is small.

**Response.** Proposed: at least two replicas across two availability zones, and
readiness checks that reflect real dependency health. Implemented: graceful
shutdown. On `SIGTERM`, `server.js` stops accepting connections, lets in-flight
requests finish, closes the cache and the pool, and forces an exit after 10
seconds.

**Observed (implemented).** With three replicas, stopping one produced twelve
consecutive `200` responses. With all replicas stopped, `/api/*` returned `502`
and Nginx served its own maintenance page while the static site kept loading: a
controlled failure message rather than a browser connection error.

**Limitations.** The prototype's load balancing is DNS round-robin, not
health-aware. Open-source Nginx cannot re-resolve a name inside an `upstream`
block, so the config resolves `backend` on every request to make `--scale` work
and gives up passive health checks in exchange (documented in
`frontend/nginx.conf`). A managed load balancer provides both, which is the gap
the proposed design closes.

---

## Scenario 3 — The database becomes unavailable

**Expected impact.** The most serious of the five. Login and enrollment both need
the database, so no student can sign in or enroll. Catalogue reads served from
the cache continue only for its 30-second TTL. Our own design adds a tension:
readiness depends on the database, so a health-aware balancer would mark every
replica not ready and drain the whole tier, stopping even those cached reads. The
prototype's Nginx does not check readiness, so there they continue until the TTL
expires.

**Response (proposed).** A synchronous standby in a second zone with automatic
failover, giving recovery in about a minute (our estimate) instead of
a restore from backup, plus point-in-time recovery for corrupt data. Readiness
could distinguish "cannot write" from "cannot serve" so cached reads survive; we
did not build this.

**Observed (implemented).** Stopping the database made `/api/health/ready` return
`503` with `"database":false`, while `/api/health/live` kept returning `alive`
and the edge `/healthz` stayed up. The orchestrator therefore has no reason to
restart healthy application containers, which avoids a crash loop. On restart
the API recovered with no intervention.

**Limitations.** Synchronous replication adds write latency to every transaction,
paid continuously to bound data loss in a rare event. Automatic failover can
cause split-brain if failure detection is wrong, so it needs a quorum or fencing.
A longer cache TTL would extend read-only survival but increase staleness; seat
counts are invalidated on every enrollment or drop and the TTL is the backstop if
an invalidation fails, so we kept it short.

---

## Scenario 4 — A container is compromised

**Expected impact.** It depends on which container, which is the argument for
segmentation.

* **Edge.** Non-root (uid 101), all capabilities dropped, read-only filesystem,
  and no route to the data network, so it cannot reach the database. It does see
  all traffic passing through, including bearer tokens, which could be replayed
  until they expire (2 hours; tokens cannot be revoked earlier, see Section 2.3).
* **Backend.** It holds the application's database credentials. That role can
  read, modify and delete rows in the application tables, including every
  student's record and password hash, but cannot change the schema and can only
  read and append to the audit log. The backend is also attached to the `edge`
  network, which allows outbound connections, so stolen data could leave the
  prototype. Only the database container, on the internal-only network, has no
  outbound route.

**Response.** Implemented: non-root users, dropped capabilities,
`no-new-privileges`, read-only root filesystems, network segmentation, a database
role with no DDL rights, an append-only audit trail, and pinned minimal base
images rebuilt rather than patched in place. Proposed: deny-by-default outbound
rules for the application subnet, point-in-time recovery to undo row-level
damage, and anomaly alerting.

**Observed (implemented).** As `app_user`, `CREATE TABLE` returned *permission
denied for schema public* and `DELETE FROM audit_log` returned *permission denied
for table audit_log*. This shows the schema and audit trail are protected, not
that row-level data is, which is why recovery from backup is part of the
response.

**Limitations.** Least privilege bounds the damage but does not eliminate it: the
credential is still valid for the data the application legitimately needs.
Detection is the weak point, because a compromise that uses only legitimate
application behaviour looks like ordinary traffic, and the prototype has no
anomaly detection.

---

## Scenario 5 — A host or node becomes unavailable

**Expected impact.** In the prototype, total: every container is on one host, so
losing it loses the system until the host returns. Containers then restart by
themselves (`restart: unless-stopped`) and the named volume keeps the data,
provided the disk survives. In the proposed design, losing a node loses only the
replicas on it: the balancer stops routing to them and the orchestrator
reschedules them onto healthy nodes. Losing a zone triggers database failover to
the standby in the other zone. Capacity is reduced until replacement, but service
continues.

**Response (proposed).** Spread replicas across zones with anti-affinity rules so
they do not all land on one node. Run the database as a managed multi-AZ service.
Define infrastructure as code so a lost environment is rebuilt, not hand-repaired.
For region loss, which is rarer and outside our 99.9% target, keep cross-region
backup copies and a rehearsed recovery procedure.

**Not tested, and why.** Docker Compose schedules onto a single host. It restarts
containers but cannot reschedule them elsewhere, so there is no second node to
test against. This is a limit of the prototype environment, not of the design.

**Limitations.** Multi-AZ costs cross-zone data transfer and synchronous
replication latency, continuously. Multi-*region* would raise the ceiling further
but roughly doubles cost and operational complexity, and Section 2 argued that
our availability target does not require it. If the institution treated
registration-week downtime as unacceptable at any cost, that assumption would be
the one to revisit.
