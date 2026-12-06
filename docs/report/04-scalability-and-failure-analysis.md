# Phase 4 — Scalability and Failure Analysis  *(1–2 pages · 6 marks)*

> **Status: DRAFT with real observations.** All five scenarios are required.
> Scenarios 1–4 were actually run against the prototype on 6 December 2026 and
> the observed results are recorded below; written analysis is what is marked,
> but having run them makes the analysis concrete and gives the video something
> to show. Scenario 5 is argued only — Compose runs on one host.
>
> Each scenario needs: expected impact, recommended response or architectural
> improvement, and the relevant limitations or trade-offs.

---

## Scenario 1 — Traffic increases by 10×

**Where it breaks first.** Not the edge: static assets are at the CDN and Nginx
serves cached content cheaply. The first pressure point is the API tier, and
immediately behind it the database connection pool. Each API replica holds up
to 10 pooled connections, so replica count and database connection limit are
coupled — scaling the API tier without watching that limit moves the failure,
it does not remove it.

**Expected impact if nothing is done.** Request latency climbs, then the pool
saturates and requests queue; at the edge, the rate limiter starts returning
429s. Students see a slow, then failing, registration page at the worst
possible moment.

**Response.** Horizontal auto-scaling on CPU and request concurrency, which the
stateless API tier makes possible. The catalogue cache absorbs the read-heavy
share (20:1 by assumption) so the 10× request increase is not a 10× database
increase. Read replicas take roster and reporting queries off the primary. For a
*scheduled* peak like registration, pre-scale ahead of the window rather than
relying on reactive scaling.

**Observed in the prototype.** `docker compose up -d --scale backend=3` brought
up three replicas; ten requests to `/api/health/whoami` were answered by three
distinct container hostnames. Repeated catalogue requests returned
`X-Cache: HIT`, confirming the database is not touched on a cache hit.

**Limitations and trade-offs.** Reactive autoscaling has a lag of a minute or
more — a spike that arrives in seconds is partly absorbed by headroom you paid
for in advance, which is the real cost. Writes do not scale horizontally: all
enrollments go to one primary, which is the architectural ceiling. Beyond it the
options are sharding by term or faculty, or queueing enrollment requests and
processing them asynchronously — both add complexity we judged unnecessary at
12,000 students, and both should be named as the next step if that assumption
were wrong.

---

## Scenario 2 — A backend instance fails

**Expected impact.** With health-aware load balancing, near zero: the balancer
stops sending traffic to the failed instance, the orchestrator restarts or
replaces it, and in-flight requests on that instance fail once and are retried.
Capacity drops by 1/N until replacement, which matters only if N is small.

**Response.** Minimum two replicas across two availability zones; readiness
checks that reflect real dependency health; graceful shutdown so a replica
being replaced finishes its in-flight work rather than dropping it. The
prototype implements the last of these — `server.js` handles `SIGTERM`, stops
accepting connections, and closes the pool.

**Observed.** With three replicas, stopping one produced twelve consecutive
`200` responses — no user-visible impact. With *all* replicas stopped,
`/api/*` returned `502` and Nginx served its own maintenance page, while the
static site kept loading. That is the designed behaviour: a controlled failure
message rather than a browser connection error.

**Limitations and trade-offs.** The prototype's load balancing is DNS
round-robin, not health-aware — Nginx open source cannot re-resolve names inside
an `upstream` block, so we resolve per request to make scaling work and give up
passive health checks in exchange. A managed load balancer provides both. Say
this plainly; it is a known limitation of the prototype, documented in
`frontend/nginx.conf`, and it is exactly the gap the proposed design closes.

---

## Scenario 3 — The database becomes unavailable

**Expected impact.** The most serious of the five. Reads served entirely from
cache continue until the TTL expires; everything else fails. No student can
enroll. This is a full outage of the system's purpose, even though every other
component is healthy.

**Response.** Synchronous standby in a second zone with automatic failover,
giving an RTO of roughly a minute rather than a restore from backup. Readiness
checks that fail — so the load balancer stops sending traffic — while *liveness*
still passes, so the orchestrator does not restart-loop healthy application
containers during a database outage. Point-in-time recovery for the case where
the data itself is corrupt rather than unreachable.

**Observed.** Stopping the database made `/api/health/ready` return `503` with
`"database":false`, while `/api/health/live` kept returning `alive`. The edge
`/healthz` stayed up. On restart the API recovered on its own with no
intervention. The liveness/readiness split is the part worth demonstrating: it
is the difference between a degraded system and a crash loop.

**Limitations and trade-offs.** Synchronous replication costs write latency on
every transaction — paid continuously to bound data loss in a rare event, and
that is the trade. Automatic failover can produce split-brain if the detection
mechanism is wrong, so it needs a quorum or fencing. A longer cache TTL would
extend read-only survival but increase staleness; with seat counts, stale data
means showing seats that are gone, so we chose the short TTL.

---

## Scenario 4 — A container is compromised

**Expected impact.** Depends entirely on which one, which is the argument for
segmentation. Compromising the **edge** container yields a non-root process with
no capabilities, a read-only filesystem, and no route to the data network —
the attacker can see traffic passing through but cannot reach the database.
Compromising the **backend** gives the application's database credentials, and
therefore the data that role can reach: read and write on application tables,
append-only on the audit log, and no ability to drop or alter anything.

**Response.** Least privilege at every layer, which is why the attacker's reach
is bounded: non-root users, dropped capabilities, `no-new-privileges`,
read-only root filesystems, network segmentation, a database role with no DDL
rights, and an append-only audit trail that a compromised application cannot
erase to cover its tracks. Plus the supply-chain controls: pinned minimal base
images, rebuilt and redeployed rather than patched in place.

**Observed.** Connecting as `app_user` and attempting `CREATE TABLE` returned
*permission denied for schema public*; `DELETE FROM audit_log` returned
*permission denied for table audit_log*. The blast radius is bounded in fact,
not just in intent.

**Limitations and trade-offs.** The application credential is still valid for
the data it legitimately needs — least privilege bounds the damage, it does not
eliminate it. Detection remains the weak point: a compromise that uses only
legitimate application behaviour looks like ordinary traffic in the logs. That
is the case for anomaly detection and alerting, which the prototype does not
have.

---

## Scenario 5 — A host or node becomes unavailable

**Expected impact.** In the prototype, total: every container is on one host, so
losing it loses the whole system. In the proposed design, losing one node loses
only the replicas scheduled on it — the load balancer stops routing to them and
the orchestrator reschedules them onto healthy nodes. Losing an entire
availability zone triggers database failover to the standby in the other zone.
Capacity is reduced until replacement; service continues.

**Response.** Spread replicas across availability zones with anti-affinity
rules, so the orchestrator does not quietly place every replica on one node. Run
the database as a managed multi-AZ service. Define infrastructure as code so a
lost environment can be rebuilt rather than hand-repaired. For region loss —
rarer, and outside our 99.9% target — cross-region backup copies and a
documented, rehearsed recovery procedure.

**Not tested, and why.** Docker Compose schedules onto a single host. It
restarts containers but cannot reschedule them elsewhere, so there is no second
node for this scenario to exercise. This is a limitation of the prototype
environment, not of the design, and it is the clearest example of why the
prototype is a model of the architecture rather than an instance of it.

**Limitations and trade-offs.** Multi-AZ costs cross-zone data transfer and
synchronous replication latency, continuously. Multi-*region* would raise the
ceiling further but roughly doubles cost and operational complexity, and we
argued in Phase 2 that our availability target does not require it. If the
institution later treated registration-week downtime as unacceptable at any
cost, that assumption — and this decision — would be the one to revisit.
