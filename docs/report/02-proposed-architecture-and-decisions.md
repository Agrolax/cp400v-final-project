# Phase 2 — Proposed Architecture and Decisions  *(4–5 pages · 12 + 9 marks)*

## Purpose, users, and requirements

The University Student Service Platform lets students find courses, enroll in
and drop them, and see their schedule, and lets advisors see who is enrolled
in the courses they support. The intended users are students and advisors.
It serves about 12,000 students and 400 advisors and staff, which is an
assumption. Fees, grades of record, and timetabling are out of scope.

| # | Functional requirement | Actor |
|---|---|---|
| F1 | Authenticate users with their university credentials. | All users |
| F2 | Let students browse and search the course catalogue, showing current seat availability. | Student |
| F3 | Let a student enroll in a course, and reject the request if the course is full. | Student |
| F4 | Let a student drop a course and view their current schedule. | Student |
| F5 | Let advisors view the enrollment roster of a course. | Advisor |
| F6 | Record every sign-in and enrollment change in an audit log. | System |

| # | Requirement | Driven by |
|---|---|---|
| R1 | Serve about 1,000 concurrent users at the registration peak, about 150 normally, and absorb a 10× spike for 30–60 minutes without manual intervention. | Peak concurrency |
| R2 | 99.9% availability during term and 99.99% during registration windows; survive the loss of an instance or an availability zone. | Availability target |
| R3 | Lose no confirmed enrollment; lose at most 5 minutes of other data; restore service within 30 minutes. | Recovery targets |
| R4 | Protect personal information in transit and at rest; keep all data in Canada; let a student see only their own record. | Privacy law |
| R5 | Never assign the same last seat to two students. | Enrollment correctness |
| R6 | Be operable by a small team that also runs other systems, at a predictable cost within a fixed annual budget. | Operating context |

Traffic is spiky but predictable because registration opens at a published
time. The workload is read-heavy, about twenty reads per write by assumption,
and every seat-taking write must be correct (R5). The first favours elastic,
stateless compute. The second favours caching for reads and a transactional
database for writes.

## Architecture

![Proposed cloud architecture](../diagram/architecture.png)

The diagram shows one public cloud, one Canadian region, at least two
availability zones, and three trust boundaries inside a virtual private cloud
(Section 14.13), because the data is personal information that must stay in
Canada. It is easiest to read by following one request, a student opening the
catalogue during registration.

**Entry point.** Managed DNS with health-checked failover resolves the name,
and a CDN serves static files close to the user, so only API calls reach our
infrastructure. This follows the edge computing architecture, which moves
lighter processing closer to users (Section 15.12).

**Public subnet, trust boundary 1.** A web application firewall filters
attacks, and a managed Layer 7 load balancer terminates TLS 1.3 and forwards
to a healthy Nginx edge instance. The edge routes by path, rate-limits login
more tightly than the rest of the API, and adds security headers. This is
workload distribution (Section 13.1), with path routing as content-aware
distribution (Section 9.2). This is the only tier the internet can reach.

**Private application subnet, trust boundary 2.** Stateless API containers,
run by a managed orchestrator, accept traffic only from the edge. Each
request carries a signed token, so any replica can serve it. Redundant API
copies behind the load balancer form service load balancing (Section 13.5).
Replicas are added before the known peak and then on CPU and request rate,
which is dynamic horizontal scaling (Section 13.3). Containers that fail a
liveness check are restarted automatically, applying dynamic failure
detection and recovery (Section 14.10).

**Private data subnet, trust boundary 3.** The API checks an in-memory cache
with a 30-second lifetime, cleared when seat counts change, then the managed
PostgreSQL database. The primary has a synchronous standby in a second zone
with automatic failover, applying redundant storage (Section 13.8) as an
active-passive failover system (Section 9.6). An asynchronous read replica
serves rosters and reports. Documents, about 2 TB and growing about 300 GB a
year, live in encrypted object storage. This subnet has no internet route.
Each subnet is a logical network perimeter (Section 8.1).

**Shared services.** Single sign-on through the university identity provider,
with multi-factor authentication for staff, a secrets manager with rotation,
central logging and alerting, automated backups with point-in-time recovery
and encrypted daily copies in a second Canadian region, and infrastructure
as code. The backup copy follows resilient disaster recovery (Section 14.7),
and infrastructure as code reflects rapid provisioning (Section 14.11).
Secondary copies in another region can raise legal concerns (Section 13.8),
so backups and replicas stay in Canada, following distributed data
sovereignty (Section 14.8).

This design addresses the requirements as follows. Stateless replicas and
pre-scaling address the registration peak (R1). Multiple zones, health
checks, and a standby database address availability and instance or zone
loss (R2, R3). Encryption, private subnets, and record-level access address
privacy (R4). A locked transaction on the course row addresses the seat rule
(R5). Managed services address operation by a small team (R6).

## Decisions

Each decision records why the component was selected, the alternatives, the
advantages and disadvantages, and the trade-off.

**Containers on a managed orchestrator.** The same image runs on a laptop, in
the prototype, and in production. An orchestrator deploys containers across
nodes, balances load, scales with demand, and restarts failed containers
(Section 6.3), which the registration peak needs. Rolling deploys follow
nondisruptive service relocation, where a new instance must be serving before
the old one is removed (Section 14.4). The advantage is one artifact from
development to production, with replacement handled by the platform. The
disadvantage is operational complexity. Virtual machines on infrastructure
leave administration and patching to the consumer (Section 4.3), which
conflicts with R6. Serverless functions suit bursty load, but cold starts add
latency at the peak, and each instance opens its own database connection, so
a 10× spike becomes a 10× spike in connections. Containers share a bounded
pool of 10 connections per replica in the prototype. The trade-off is
orchestration complexity, limited by using a managed orchestrator.

**Managed PostgreSQL with a synchronous standby.** R5 needs real
transactions. In the prototype, enrolling locks the course row, counts seats,
and inserts in one transaction, so two requests for the last seat are handled
one after the other. Relational storage protects data integrity through table
relationships (Section 8.4). Replication can be synchronous or asynchronous
(Section 13.8). A synchronous standby means a failover loses no confirmed
enrollment, while rosters can read slightly stale data from an asynchronous
replica. The advantage is correctness and managed failover. The disadvantage
is higher cost, some lock-in, and extra latency on every write. A document
database can be more horizontally scalable, but loses much of the native form
and validation of the data (Section 8.4), which would push the seat rule into
application code. Self-managed PostgreSQL is cheaper, but the team would own
backups and failover testing. Asynchronous replication alone could lose
confirmed enrollments. All writes go to one primary, a known limit of
relational cloud storage (Section 8.4). With under 50 GB of records and
12,000 students it is sufficient. The next step would be partitioning or
queuing enrollments.

**A shared cache with a 30-second lifetime.** This is our own design choice,
since Chapters 13–15 do not cover caching. With twenty reads per write,
caching the catalogue means a 10× rise in requests is not a 10× rise in
database queries. The prototype returns a cache hit on repeat requests and
clears the cache on every enrollment or drop. The advantage is lower database
load. The disadvantage is one more component, and up to 30 seconds of stale
seat counts. Alternatives are no cache, a longer lifetime that risks showing
seats that are gone, or a cache on each replica that cannot be cleared
consistently. This is safe because the database makes the final decision, and
if the cache fails the API falls back to the database.

**Managed load balancer plus an Nginx edge tier.** When an instance fails,
the failover system removes it from the load balancer and the others take
over (Section 9.6), so a failure costs capacity, not requests. Nginx holds
the application rules: path routing, rate limits, headers, and a maintenance
page. The advantage is health-aware routing. The disadvantage is another paid
managed service and provider dependency. DNS round-robin is free and is not
health-aware. The prototype uses it between Nginx and the API, because
open-source Nginx cannot look up names again inside an upstream block, so it
gives up passive health checks to make scaling work.

**Stateless signed tokens and three trust boundaries.** Both are our own
design choices that support textbook patterns. Signed tokens keep no session
on any server, which lets dynamic horizontal scaling (Section 13.3) add
replicas without copying session state. The three subnets are logical network
perimeters (Section 8.1) inside the virtual private cloud (Section 14.13):
each tier reaches only its neighbour, and the data tier has no way out to the
internet. The advantage is that any replica can serve any request, and a
compromise of one tier does not reach every other tier. The disadvantage is
that tokens cannot be revoked early, so they expire after 2 hours, and
segmentation means more configuration and harder debugging. Server-side
sessions allow instant revocation and add a store every request depends on.
One flat network is simpler and lets any compromise reach everything.

| Area | Chosen | Main alternatives | Trade-off accepted |
|---|---|---|---|
| Compute | Containers, managed orchestrator | VMs; serverless | Orchestration complexity |
| Database | Managed PostgreSQL, synchronous standby, asynchronous replica | Document store; self-managed; asynchronous only | Cost, lock-in, write latency, one write primary |
| Cache | Shared, 30 s lifetime, cleared on write | None; longer lifetime; per-replica | Up to 30 s stale reads |
| Load balancing | Managed Layer 7 balancer and Nginx edge | DNS round-robin | Managed-service cost |
| Sessions and network | Signed tokens; three subnets | Server sessions; flat network | No early revocation; more configuration |
| Storage | Object storage for documents | Database blobs | Two systems to secure |
| Service model | PaaS-leaning managed services (Section 4.3) | IaaS; SaaS | Premium over IaaS, less control |
| Deployment model | One public cloud, one Canadian region, two or more zones (Section 4.4) | Private; hybrid; multicloud (Section 13.9) | Provider dependency; residency fixed by contract (Section 14.8) |

Nearly every choice trades money and control for operational capacity, which
is right because we assume a small team (R6). With a larger team,
self-managed infrastructure would be cheaper. If registration needed more
than the 99.99% target, multiple regions would be justified despite roughly
double the cost. The main benefit of multicloud, avoiding lock-in
(Section 13.9), is given up for a single set of tools.

## How the prototype represents the design

| Design component | Prototype | Status |
|---|---|---|
| DNS, CDN, WAF, TLS | None | Proposed only |
| Load balancer and edge tier | `frontend` (Nginx): routing, rate limits, headers | Partly: no TLS; not health-aware |
| Stateless API tier | `backend`, `--scale backend=N` | Implemented |
| Orchestrator | Docker Compose | Partly: restarts, cannot reschedule across hosts |
| Database | `db` (PostgreSQL 17), named volume, least-privilege role | Implemented; standby and replica proposed |
| Cache | `cache` (Redis), 30 s lifetime | Implemented |
| Object storage | None | Proposed only |
| Trust boundaries | Two Docker networks, data network is internal | Implemented (two, not three) |
| SSO, secrets manager, monitoring, backups | `.env` secrets, JSON logs, `audit_log` table | Proposed only |

The prototype represents the design by running the edge, API, database, and
cache locally, with service communication through Docker networks and
persistent data on a named volume. Its limitations are one host, no HTTPS,
one database instance, and no backups. Those limits belong to a local
prototype. They are not gaps that the proposed design leaves unaddressed.
