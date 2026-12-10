# Cloud Architecture Investigation, Design and Prototype
## University Student Service Platform

**CP400V — Cloud Computing · Final Project**

| | |
|---|---|
| Team | _add names and student numbers_ |
| Submitted | _date_ |
| Prototype repository | https://github.com/Agrolax/cp400v-final-project |
| Demonstration video | _add link_ |

---

### Central question

How would we design a cloud architecture for a university student service
platform, and why are the selected cloud technologies appropriate?

### How to read this report

Two distinctions are maintained throughout, because the project brief asks for
both:

1. **Sourced versus assumed.** Claims drawn from the course textbook carry a
   citation. Everything else is an assumption we made, collected in the
   Assumptions section and labelled as such wherever it is used.
2. **Implemented versus proposed.** The working prototype implements part of
   the proposed architecture. Every capability and every security control is
   marked as one or the other. Nothing proposed is described as if it were
   built.

A working prototype accompanies this report. Setup and verification
instructions are in the repository `README.md`; the architecture diagram is
`docs/diagram/architecture.png`.

---


## 1. Architecture Investigation

This section assesses cloud architecture patterns from the course textbook
for a university student service platform. Three characteristics of the
workload drive the choice. Registration opens at a scheduled time and raises
traffic to about ten times the normal level for 30–60 minutes (A1). Students
browse the catalogue and check seats far more often than they enroll, about
twenty reads for every write (A2). Each course has a fixed number of seats,
and two students must never receive the same last seat (A3). The peak favours
distribution and elasticity, the read ratio favours caching, and the seat
rule keeps enrollment writes on one transactional database. The assumptions
are our estimates, not figures taken from a source, and they are listed at
the end of this section.

### Workload distribution and service load balancing

Workload distribution (Section 13.1) places a load balancer in front of two
or more identical copies of a service. The balancer spreads requests across
the copies and stops sending traffic to a copy that fails its health check.
Its main parts are the balancer, the service instances, and the health
checks. Service load balancing (Section 13.5) is a specialised form in which
routing can depend on what a request is for.

No single instance is then a bottleneck or a single point of failure, and
capacity grows by adding instances. The balancer must itself be made
redundant, and the pattern helps only the tier it sits in front of. More
application instances do not fix a slow database, and they can increase
connections to it. Because the workload is read-heavy (A2), the design pairs
this pattern with an in-memory cache for the catalogue and seat counts, and
with a content delivery network for static files.

The pattern is central because the registration peak (A1) is too large for
one server. The prototype shows it directly: scaling the backend to three
replicas and calling `/api/health/whoami` repeatedly returns three different
container hostnames. The Nginx edge also routes by path and gives
`/api/auth/login` a stricter rate limit than the rest of the API.

### Dynamic scalability and elastic resource capacity

Dynamic scalability (Section 13.3) adds or removes whole instances when
measured usage crosses a threshold. Elastic resource capacity (Section 13.4)
adds CPU and memory to an existing server. Capacity then follows demand, so
peak-sized infrastructure is paid for mainly during the peak.

New instances take time to start, so a sudden spike can arrive before scaling
catches up. Adding instances works cleanly only for stateless services.
Adding resources to one server has an upper limit. Scaling the application
tier also increases pressure on the database connections behind it.

The pattern fits because the peak is large and scheduled (A1). Capacity is
added before registration opens, and autoscaling covers demand beyond that.
The API keeps no session data on the server and uses signed, expiring tokens,
so any replica can serve any request. This is implemented in the prototype.
The API is packaged as containers (Sections 6.2–6.4), which start in seconds
and run the same way on a laptop as in production. Virtual machines start too
slowly for this spike, and serverless functions handle long-lived database
connections poorly. Extra CPU and memory are reserved for the database,
which cannot be split across servers for writes (A3).

### Redundant storage

Redundant storage (Section 13.8) keeps a copy of the primary storage on a
secondary device and redirects access to the secondary if the primary fails.
Its parts are the primary, the secondary, replication, and failover control.
A storage failure then becomes a short outage rather than lost student
records (A4).

Synchronous replication prevents data loss and adds delay to every write.
Asynchronous replication avoids that delay and can lose the most recent
writes. Incorrect failure detection can leave two primaries running at once,
which is called split-brain.

Enrollments are written to one relational primary. The seat check and the
update happen in one locked transaction, so two students cannot take the same
last seat (A3). The design proposes a synchronous standby in a second
availability zone, accepting the extra write delay, and an asynchronous read
replica for reports, where slightly stale data is acceptable. Uploaded
documents go to object storage, copied across zones by the provider.
Encrypted backups are copied daily to a second Canadian region.

These are proposed as managed services, a Platform-as-a-Service approach
(Section 4.3), because a small team (A6) could not reliably patch servers,
run backups, and test failover on self-managed infrastructure
(Infrastructure-as-a-Service). Buying a complete student information system
(Software-as-a-Service) is excluded because the project requires designing
the architecture. Managed services cost more than raw infrastructure, give
less tuning control, and depend on the provider. A private cloud was rejected
because it needs redundant hardware in two sites and staff to operate it. A
hybrid design keeps that staffing problem for the on-premises half. The
prototype runs one database on a named Docker volume, which keeps data
across restarts and has no redundancy.

### Failure detection and recovery

Dynamic failure detection and recovery (Section 14.10) uses a watchdog that
monitors services, detects failures, and restarts, replaces, or reroutes
around the failed component. If automatic recovery fails, it notifies an
administrator. Routine failures can then be handled in seconds, which makes
99.9% availability (A4) achievable for a small team (A6).

The pattern can recover only from failures it can detect. A check that only
confirms a process is listening will pass a service that is running and
returning wrong answers, or one whose database has disappeared. A check that
is too strict will restart healthy services during a database outage and
turn a partial failure into a full one.

The prototype therefore uses two checks, following the liveness and readiness
model used by Kubernetes (Kubernetes Documentation, n.d.). Liveness reports
only whether the process is running. Readiness also requires the database to
respond. When the database was stopped during testing, readiness returned
HTTP 503 so traffic would be sent elsewhere, liveness kept passing so
containers were not restarted in a loop, and the API recovered on its own
when the database returned.

### Zero downtime and service relocation

Zero downtime (Section 14.5) and nondisruptive service relocation
(Section 14.4) move or replace services without interrupting users. New
instances are started and confirmed healthy before old ones are removed.
Updates then do not need an outage window, which matters because the platform
is used throughout the term. Services must be stateless and must shut down
gracefully, because an instance stopped abruptly drops the work it was doing.

The prototype implements graceful shutdown. When the API receives `SIGTERM`,
it stops accepting new connections, finishes requests already in progress,
and then closes its database connections.

### Virtual private cloud

A virtual private cloud (Section 14.13) is an isolated network inside a
public cloud, where the consumer controls subnets and routing. Each part of
the system can then be reached only by the parts that need it. Isolation from
other cloud customers is still provided by the cloud provider, because cloud
resources are shared pools (Section 13.2).

The pattern fits because the platform holds personal information protected
by provincial privacy law (A5). The network has three trust zones: a public
subnet with only the load balancer, a private application subnet for the
API, and a private data subnet for the database, which only the API can
reach. Security groups (Section 10.4) allow only HTTPS on port 443 to reach
the load balancer. Data is encrypted in transit and at rest (Section 10.1).
Students sign in through university single sign-on (Section 10.6),
administrators use multi-factor authentication (Section 10.11), and activity
is logged (Section 11.6). Resources and backups stay in Canadian regions
(Section 14.8).

The proposed deployment is a public cloud in one Canadian region across
multiple availability zones (Section 4.4). A multicloud design
(Section 13.9) was rejected because it doubles the tools and security
models, while one provider's multi-zone design already meets the 99.9%
target (A4). The accepted risk is dependence on one provider, with data
residency fixed by contract.

The prototype approximates the trust zones with separate Docker networks and
does not expose the database port. Docker Compose is not an orchestrator. It
restarts failed containers on one host and cannot move a workload to another
node, which is why host failure is argued in writing rather than
demonstrated.

### Cloud bursting, considered and rejected

Cloud bursting (Section 13.6) runs normal load on an organisation's own
servers and moves extra demand into a public cloud when a threshold is
crossed. That appears to suit a system that is quiet most of the year and
spikes at registration (A1).

It is rejected here. Running two environments, keeping their data
synchronised, and testing a failover path used only a few times a year is too
much for a small team (A6). Bursting is justified when existing on-premises
capacity must stay in use. Scheduled scaling in one cloud gives the same
elasticity with less operational cost.

### Assumptions

These assumptions are our own estimates. Section numbers refer to Erl and
Barceló Monroy (2023).

| Label | Assumption | Leads to |
|---|---|---|
| A1 | About 12,000 students and 400 staff. About 150 users online normally, rising to about 1,000 concurrent users for 30–60 minutes when registration opens. | Workload distribution (13.1); dynamic scalability (13.3) |
| A2 | About 20 reads for every write. | Caching and a read replica, with workload distribution (13.1) |
| A3 | Each course has a fixed seat limit. Two students must never receive the same last seat. | One transactional primary, protected by redundant storage (13.8) |
| A4 | 99.9% availability during term and 99.99% during registration. Restore within 30 minutes. No confirmed enrollment lost. Other data may lose up to 5 minutes. | Redundant storage (13.8); failure detection and recovery (14.10); zero downtime (14.5) |
| A5 | Under 50 GB of records. About 2 TB of documents, growing by about 300 GB per year. Student records are personal information under Ontario privacy law and must stay in Canada. | Redundant storage (13.8); virtual private cloud (14.13) |
| A6 | A small team runs the platform beside other systems, on a fixed annual budget where predictable cost matters more than the lowest price. | Managed services (4.3); reject cloud bursting (13.6) |

---


## 2. Proposed Architecture and Decisions

### 2.1 Requirements the architecture must meet

Drawn from the assumptions in `05-assumptions.md`.

| # | Requirement | Driven by |
|---|---|---|
| R1 | Serve ~1,000 concurrent users at the registration peak, ~150 normally | Peak assumption |
| R2 | Absorb a ~10× traffic increase without manual intervention | Peak multiplier |
| R3 | 99.9% availability during term; 99.99% in the registration window | Availability target |
| R4 | Survive the loss of any single instance, and of an availability zone | Availability target |
| R5 | Lose no more than 5 minutes of committed data; recover within 30 minutes | RPO / RTO |
| R6 | Protect student personal information in transit and at rest | Data classification |
| R7 | Enforce that a student sees only their own record | Data classification |
| R8 | Never double-book a seat, even under concurrent requests | Correctness of enrollment |
| R9 | Be operable by a small team alongside other systems | Operating context |
| R10 | Produce an audit trail of authentication and enrollment changes | Record-keeping |

### 2.2 The architecture

See `../diagram/architecture.png`. Describe it as a request walking through the
tiers; do not just list boxes.

**Entry.** Public DNS with health-checked failover resolves the service name. A
CDN serves static assets from an edge location, so most page loads never reach
our infrastructure at all. This directly serves R1 and R2: the catalogue page
itself is the highest-volume request and is the cheapest to push to the edge.

**Public subnet (trust boundary 1).** A WAF filters known attack patterns and
absorbs volumetric traffic ahead of anything we run. Behind it, a managed load
balancer terminates TLS 1.3 and distributes requests across an auto-scaling
group of reverse-proxy instances, spread across two availability zones with a
minimum of two instances. This is the only tier reachable from the internet
(R4, R6).

**Private application subnet (trust boundary 2).** Stateless API containers,
managed by a container orchestrator, with no inbound route from the internet —
their security group admits traffic only from the edge tier. Sessions are
signed tokens rather than server-side state, so any replica can serve any
request. *This single property is what makes R2 achievable*: adding capacity is
adding identical containers, with nothing to migrate and no sticky sessions.

**Private data subnet (trust boundary 3).** A managed SQL primary in zone a
with a synchronous standby in zone b and automatic failover (R4, R5); an
asynchronous read replica absorbing roster and reporting queries (R1, given the
20:1 read ratio); an in-memory cache holding the course catalogue on a 30-second
TTL; and object storage for transcripts and uploaded documents. This subnet has
no route to the internet in either direction, so a compromised database
container cannot exfiltrate data outward (R6).

**Cross-cutting.** Identity provider with MFA for staff (R6, R7), secrets
manager with rotation, monitoring that both alerts humans and feeds the
autoscaler (R2), automated backups with point-in-time recovery (R5), a
controlled image supply chain, and infrastructure as code (R9).

### 2.3 Architecture decisions

The brief asks four questions of each major component: why it was selected,
what alternatives were considered, the advantages and disadvantages, and the
trade-offs affecting cost, performance, scalability, availability or security.
The table answers them compactly; expand the ones marked **[expand]** into a
paragraph each — those are where the marks for justification sit.

| Component | Chosen | Alternatives considered | Why this one | What it costs us |
|---|---|---|---|---|
| **Compute [expand]** | Containers on a managed orchestrator | VMs; serverless functions | Identical artifact from laptop to production; orchestrator handles rolling deploys and rescheduling | Orchestration is real operational complexity; the team must learn it |
| **Serverless, specifically** | Rejected | — | Would suit the bursty registration peak well | Cold starts hurt the latency-sensitive catalogue; the enrollment transaction wants a persistent pooled connection, and per-request connections exhaust a database's connection limit under exactly the spike we are designing for |
| **Database [expand]** | Managed relational (PostgreSQL) | Self-managed PostgreSQL; a document store | Enrollment is inherently relational and needs real transactions for R8; managed service supplies replication, failover and PITR we would otherwise build | Higher unit cost than self-managed; less tuning control; some lock-in |
| **Document store, specifically** | Rejected | — | Would scale writes more easily | Seat capacity is a correctness constraint under concurrency. Enforcing it without multi-row transactions means application-level coordination, which is harder to get right than a row lock |
| **Cache** | In-memory cache, 30 s TTL, invalidated on write | No cache; longer TTL; cache per instance | Serves the 20:1 read ratio; removes the catalogue query from the hot path | Staleness window; a shared cache is one more component to run and secure |
| **Load balancing [expand]** | Managed L7 load balancer + reverse-proxy tier | DNS round-robin; self-managed proxies only | Health-aware: removes failing instances instead of continuing to send them traffic. DNS round-robin cannot do this — a cached record keeps pointing at a dead host | Managed service cost; another provider dependency |
| **Storage** | Object storage for documents, relational for records | Documents as database blobs | Blobs bloat the database, slow backups and are expensive per GB | Two storage systems to secure and back up consistently |
| **Scaling** | Horizontal, stateless, metric-driven | Vertical scaling | Vertical scaling has a ceiling and needs a restart; horizontal adds fault tolerance as a side effect | Requires statelessness as a hard design constraint throughout |
| **Networking** | Three subnets, security groups between tiers | One flat network | Containment: a compromise of the edge tier does not reach the database | More configuration; harder to debug connectivity |
| **Sessions [expand]** | Signed, expiring tokens | Server-side sessions in a shared store | No shared session state, so any replica serves any request | A token cannot be revoked before it expires; mitigated with a short TTL (2 h) and, for a production system, a revocation list for high-risk events |
| **Deployment model** | Public cloud, one region, multiple AZs | Private; hybrid; multi-cloud | Meets 99.9% without a second operating model | Provider dependency; data residency must be contractually fixed |
| **Service model** | PaaS-leaning managed services | IaaS; off-the-shelf SaaS | Buys operational capacity the assumed team does not have (R9) | Premium over raw IaaS; less control |

#### The trade-off worth writing a full paragraph about

**Managed services versus control.** Every managed choice above trades money
and control for operational capacity. That is defensible under R9 and only
under R9: with a larger operations team the calculus changes, and a
self-managed stack on IaaS would be cheaper at this scale. Say this explicitly.
A decision presented as unconditionally correct reads as unconsidered; a
decision presented with the condition that makes it correct reads as
engineering.

### 2.4 How the prototype maps onto this design

| Design component | Prototype | Status |
|---|---|---|
| CDN, WAF, TLS termination | — | **Proposed only** |
| Managed load balancer | `frontend` container (Nginx) | Partly — routing, rate limiting and health endpoint are real; health-aware balancing and TLS are not |
| Edge / reverse-proxy tier | `frontend` container | Implemented |
| API tier, stateless, scalable | `backend`, `--scale backend=N` | Implemented and demonstrated |
| Container orchestrator | Docker Compose | Partly — restarts containers; does not reschedule across nodes |
| Primary database | `db` container on a named volume | Implemented |
| Standby + read replica | — | **Proposed only** |
| Cache | `cache` container | Implemented |
| Object storage | — | **Proposed only** |
| Network trust boundaries | Two Docker networks, `data` is `internal: true` | Implemented |
| Identity provider, secrets manager, monitoring, backups | — | **Proposed only** (local equivalents: env-var secrets, JSON logs, `audit_log` table) |

**What the prototype cannot show, and why.** It runs on one host, so it cannot
demonstrate zone failure, cross-zone replication or node rescheduling. It has no
TLS because there is no certificate authority for `localhost` worth the
complexity. These limits are a property of a local prototype, not gaps in the
design — but they are the reason the host-failure scenario in Phase 4 is argued
rather than tested.

---


## 3. Assumptions

Everything below is an assumption we made for this project, not a figure taken
from any source. These numbers drive the sizing, scaling and availability
decisions in the design, so they are stated once here and referred back to.

### Scale and usage

| Assumption | Value | Why we chose it |
|---|---|---|
| Registered students | ~12,000 | Comparable to a mid-sized Canadian university |
| Staff and advisors | ~400 | Roughly one advisor per 30 students |
| Concurrent users, normal term | ~150 | Course browsing is occasional, not continuous |
| Concurrent users, peak | ~1,000 | Registration opening is the worst case |
| Peak multiplier | ~10× baseline | Registration day concentrates a term's traffic into minutes |
| Read:write ratio | ~20:1 | Students browse far more than they enroll |
| Peak duration | 30–60 minutes | Registration windows open by year/program |

### Data

| Assumption | Value | Why |
|---|---|---|
| Relational data | < 50 GB | Students, courses, enrollments and history are small, structured rows |
| Object storage | ~2 TB, growing ~300 GB/year | Transcripts, letters and uploaded documents |
| Retention | 7 years after graduation | Typical institutional record-retention policy |
| Data classification | Personal information under provincial privacy law | Student records are not public data |

### Availability and recovery

| Assumption | Target | Why |
|---|---|---|
| Availability | 99.9% during term (~43 min/month) | An outage blocks registration but is not life-safety critical |
| Availability, registration window | 99.99% | The cost of downtime is concentrated here |
| RPO (max acceptable data loss) | ≤ 5 minutes | A lost enrollment must be re-done by a student, not silently dropped |
| RTO (max acceptable downtime) | ≤ 30 minutes | Within one registration window |
| Planned maintenance | Outside term, announced | Students tolerate scheduled, not surprise, downtime |

### Operating context

* The institution already runs an identity provider, so the platform federates
  rather than owning primary credentials. The prototype implements local
  password authentication only, because an external identity provider cannot be
  run offline.
* All users are in one region (Ontario), so a single-region, multi-AZ design is
  sufficient; multi-region is for disaster recovery, not latency.
* A small operations team runs this alongside other systems, which pushes the
  design toward managed services over self-hosted equivalents.
* Budget is institutional and fixed annually, so predictable cost matters more
  than squeezing out the lowest possible bill.

### What we deliberately left out of scope

Fees and payments, grade entry and transcripts of record, timetable conflict
resolution, and the mobile application. They would not change the architectural
shape of the system, and including them would have made the prototype too large
to build and demonstrate.

---


## 4. Security Analysis

### Summary table

| # | Area | Risk if uncontrolled | Control | Status |
|---|---|---|---|---|
| 1 | Authentication | Stolen or guessed credentials give full access to a student record | bcrypt hashing (cost 12); signed tokens expiring in 2 h; identical error and identical timing for unknown account and wrong password | **Implemented** |
| 1b | Authentication | Password reuse across services | Federate to the institutional identity provider; MFA for staff | Proposed |
| 2 | Authorisation | A student reads or edits another student's record | Every query scoped to the authenticated subject; role check on advisor routes | **Implemented** |
| 3 | Network exposure | An attacker reaches the database directly | Only the edge container publishes a port; `data` network is `internal: true`, so it has no route in or out | **Implemented** |
| 3b | Network exposure | Lateral movement after a breach | Three subnets with security groups between tiers | Proposed (two Docker networks in the prototype) |
| 4 | Container privileges | A container escape becomes host root | Non-root user in every container; `no-new-privileges`; all capabilities dropped (Postgres keeps the five its entrypoint needs); read-only root filesystems | **Implemented** |
| 5 | Secrets | A credential committed to git or baked into an image is permanently exposed | Environment-supplied secrets; `.env` git-ignored; `.env.example` holds placeholders only; nothing in any image layer | **Implemented** |
| 5b | Secrets | A long-lived credential stays valid after a leak | Secrets manager with automatic rotation and access auditing | Proposed |
| 6 | Image vulnerabilities | A known CVE in a base image is exploited | Pinned, minimal official base images (`node:22.20-alpine3.21`, `postgres:17.6-alpine3.22`, `nginx:1.29-alpine3.22`); `apk upgrade` at build; multi-stage build so no compilers or dev dependencies reach the runtime image | **Implemented** |
| 6b | Image vulnerabilities | Pinned images drift out of date | Scheduled rebuilds; scanning in the pipeline; patch by rebuild-and-redeploy, never by patching a running container | Proposed |
| 7 | Data protection | Personal information readable in transit or on a stolen disk | TLS 1.3 to the edge; encryption at rest; private storage with pre-signed URLs | Proposed (prototype is plain HTTP on localhost) |
| 7b | Data protection | SQL injection exposes the whole database | Every query parameterised; request bodies schema-validated and size-capped at 32 KB | **Implemented** |
| 7c | Data protection | A compromised application drops or rewrites data | The API connects as `app_user`: no DDL rights, append-only on `audit_log` | **Implemented** |
| 8 | Logging / monitoring | A breach goes unnoticed; no record of who did what | Structured JSON logs with credentials and tokens redacted; append-only `audit_log` of logins and enrollment changes | **Implemented** |
| 8b | Logging / monitoring | Logs lost with the host; nobody watching | Centralised log shipping; alerting on failed-login spikes and error rates | Proposed |
| 9 | Backup / recovery | Data loss from failure, error or ransomware | Named volume survives `docker compose down` | Partly — persistence is real; no backups |
| 9b | Backup / recovery | — | Automated snapshots, PITR over 35 days, offline cross-region copies, rehearsed restores | Proposed |
| 10 | Resource isolation | One workload starves the others | CPU and memory limits on every container | **Implemented** |
| 11 | Abuse / brute force | Credential stuffing; scraping the catalogue | Rate limiting at the Nginx edge (1 r/s on login, 10 r/s on the API) and again in the application | **Implemented** |
| 12 | Browser-side attack | XSS steals a session; clickjacking | Strict CSP with no inline scripts; `nosniff`; `X-Frame-Options: DENY`; output escaped before reaching the DOM; token held in memory, never in `localStorage` | **Implemented** |

### Three points worth a paragraph each

**Defence in depth is the organising idea.** No single control is trusted. An
attacker who gets past the edge rate limiter still faces authentication; past
authentication, still faces per-subject authorisation; past the application,
still faces a database role with no DDL rights; and if they reach the data
network at all, it has no outbound route to carry data away. Each layer assumes
the one above it has already failed.

**Where we deliberately accepted a weaker option.** The session token is held
in browser memory rather than `localStorage`, which means a page reload signs
the user out. That is a real usability cost, taken because anything in
`localStorage` is readable by any script that manages to execute on the page.
The cloud design replaces this with an HttpOnly, Secure, SameSite cookie, which
gets both properties — but that needs TLS, which the local prototype does not
have. Name this trade-off in the video; it is the kind of thing a marker
notices is missing.

**The honest gaps.** No TLS. No external identity provider or MFA. No secret
rotation. No backups. A single database instance. These are not oversights —
they are the difference between a local prototype and a deployment, and each one
has a named control in the proposed column above.

---


## 5. Scalability and Failure Analysis

*Implemented* means the behaviour exists in the prototype. *Proposed* means
it exists only in the cloud design.

### Traffic increase of 10×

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

### Backend instance failure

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

### Database unavailability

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

### Compromised container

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

### Host or node unavailability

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

---


## 6. References

Use a consistent style (APA or IEEE — pick one and apply it throughout). The
brief requires the textbook to be cited for architecture patterns, plus any
additional sources used.

### Required

Erl, T., & Barceló Monroy, E. (2023). *Cloud Computing: Concepts, Technology,
Security & Architecture* (2nd ed.). Pearson. — Chapters 13–15.

### In-text citation pattern

Follow the brief's own example:

### Additional sources

Add anything else you actually used. Likely candidates, each cited only if you
read it:

- Official documentation for the images used in the prototype (Docker,
  PostgreSQL, Nginx, Redis, Node.js) — for the configuration claims in the
  README and the security analysis.
- A cloud provider's well-architected or reliability guidance, if you drew on it
  for the availability and failure reasoning.
- Any source consulted for the RPO/RTO or availability figures. If a figure is
  ours rather than sourced, it belongs in `05-assumptions.md` and must be
  labelled an assumption, not cited.

### Software and tooling note

State in the report that the prototype was built with Docker and Docker Compose
and lists its exact image versions in the Dockerfiles, so the build is
reproducible. Follow your course's policy on declaring AI assistance.

---


## Outstanding before submission

*(This block is generated. Delete it before you export the final document.)*

- none

- [ ] Add team names and student numbers to the front matter
- [ ] Add the demonstration video link
- [ ] Insert the architecture diagram after the Proposed Architecture section
- [ ] Confirm every textbook citation against a physical copy
- [ ] Proofread end to end
