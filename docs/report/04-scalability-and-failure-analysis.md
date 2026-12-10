# Phase 4 — Scalability and Failure Analysis  *(1–2 pages · 6 marks)*

> **Status: TRIMMED DRAFT.** Shortened to the 1–2 page target. Observed
> results are from the prototype runs on 6 December 2026.

*Implemented* means the behaviour exists in the prototype. *Proposed* means
it exists only in the cloud design.

## Traffic increase of 10×

Pressure appears first at the API tier and then at the database connection
pool. Each replica holds up to 10 pooled connections, so adding replicas
without watching that limit moves the failure instead of removing it.
Latency rises, the pool fills, and requests queue. Students may first see
`429` responses, because both prototype rate limiters are keyed on client IP
and would treat a shared campus address as one client.

The proposed response adds API replicas from CPU and request concurrency,
and adds capacity before registration opens because the peak is scheduled.
The catalogue cache serves the read-heavy share, about twenty reads per
write by assumption, so ten times the requests is not ten times the database
load. A read replica takes roster and report queries. Rate limits move from
per-IP to per signed-in student.

In the prototype, scaling the backend to three replicas made ten requests to
`/api/health/whoami` return three container hostnames. Repeated catalogue
requests returned `X-Cache: HIT`, so a cache hit does not touch the database.

Autoscaling lags by about a minute, our estimate, so a sudden spike is
absorbed by capacity added in advance. Writes stay on one primary, and each
enrollment locks its course row, so a burst for one course is handled one
request at a time. Sharding or queuing was judged unnecessary at 12,000
students.

## Backend instance failure

In the proposed design the balancer stops routing to the failed instance and
the orchestrator replaces it. Requests in flight fail and can be retried. A
retried enrollment cannot create a duplicate, because the database enforces
one enrollment per student and course. The proposed design keeps at least
two replicas across two availability zones. The prototype stops accepting
connections on `SIGTERM`, finishes in-flight requests, and then closes the
cache and the pool.

With three replicas, stopping one produced twelve consecutive `200`
responses. With every replica stopped, `/api/*` returned `502` and Nginx
served its maintenance page while the static site kept loading. Prototype
load balancing is DNS round-robin, which is not health-aware. A managed load
balancer removes failed instances and is the gap this design closes.

## Database unavailability

Login and enrollment both need the database, so no student can sign in or
enroll. Catalogue reads from the cache continue only for 30 seconds. The
proposed response is a synchronous standby in a second zone with automatic
failover, recovering in about a minute by our estimate, plus point-in-time
recovery for corrupt data.

Stopping the database made `/api/health/ready` return `503`, while
`/api/health/live` kept returning `alive` and `/healthz` stayed up. Healthy
API containers are therefore not restarted in a loop. After restart, the API
recovered with no intervention. Synchronous replication adds write latency,
and automatic failover needs a quorum or fencing to avoid two primaries.
Seat counts are cleared from the cache on every enrollment or drop.

## Compromised container

The effect depends on which container is compromised. The edge runs as a
non-root user, with capabilities dropped and a read-only filesystem, and it
cannot reach the database. It can see bearer tokens in transit, which remain
usable until they expire after 2 hours. The backend can read and change
application rows, including student records and password hashes, but cannot
change the schema and can only add to the audit log. It can also make
outbound connections. The database container cannot.

Implemented controls are non-root users, dropped capabilities,
`no-new-privileges`, read-only filesystems where the image allows it,
network separation, a database role with no schema rights, an append-only
audit trail, and pinned base images rebuilt rather than patched in place.
Proposed controls are outbound rules that deny by default, recovery from
backup, and anomaly alerts. As `app_user`, creating a table and deleting
from the audit log were both refused. Least privilege limits the damage, and
the prototype has no anomaly detection.

## Host or node unavailability

In the prototype every container is on one host, so losing the host loses
the system until it returns. Containers then restart, and the named volume
keeps the data if the disk survives. In the proposed design, losing a node
loses only the replicas on it, which are placed on healthy nodes. Losing a
zone fails the database over to the standby in the other zone.

The proposed response spreads replicas across zones, runs the database as a
managed multi-zone service, and defines the infrastructure as code. For
region loss, outside the 99.9% target, backup copies are kept in a second
Canadian region. This scenario was not tested, because Docker Compose runs
on one host and cannot place containers on another node. Multiple zones cost
cross-zone transfer and write latency. Multiple regions roughly double cost
and operational work, which the availability target does not require.
