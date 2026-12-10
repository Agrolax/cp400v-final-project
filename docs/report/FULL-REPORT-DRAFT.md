# Cloud Architecture Investigation, Design and Prototype
## University Student Service Platform

**CP400V — Cloud Computing · Final Project**

| | |
|---|---|
| Team | Grewal, Uzair; Ishaq, Moeez; Qazi, Emaad; Ristic, Alexander; Shukur, Safdar Md Abdus |
| Submitted | 10 December 2026 |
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
routing can depend on what a request is for. Its main parts are redundant
service copies, a service-aware balancer, and service-level health
information.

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
adds CPU and memory to an existing server. Their main parts are a metrics
source, scaling rules, and a way to create or resize capacity. Capacity then
follows demand, so peak-sized infrastructure is paid for mainly during the
peak.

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
around the failed component. Its main parts are a monitor with a definition
of failure, recovery actions, and an escalation path. If automatic recovery
fails, it notifies an administrator. Routine failures can then be handled in
seconds, which makes 99.9% availability (A4) achievable for a small team (A6).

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

### Security controls

Security controls in the textbook support this design. Security groups
(Section 10.4) restrict which traffic may enter each tier. Encryption in
transit and at rest (Section 10.1) protects student records. Single sign-on
(Section 10.6) and multi-factor authentication for staff (Section 10.11)
reduce the risk from stolen passwords. Logging (Section 11.6) records
sign-in and enrollment changes. These controls fit because the platform
holds personal information (A5). The prototype implements password hashing,
role checks, and audit logging. Single sign-on, multi-factor authentication,
and encryption in transit are proposed for the cloud deployment.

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

### Purpose, users, and requirements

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

### Architecture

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

### Decisions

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

### How the prototype represents the design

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
have.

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

Erl, T., & Barceló Monroy, E. (2023). *Cloud computing: Concepts, technology,
security & architecture* (2nd ed.). Pearson.

The Kubernetes Authors. (n.d.). *Liveness, readiness, and startup probes*.
Kubernetes documentation.
https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/

The prototype was built with Docker and Docker Compose. Exact image versions
are listed in the Dockerfiles, so the build can be reproduced.

---


## Outstanding before submission

*(This block is generated. Delete it before you export the final document.)*

- none

- [ ] Add student numbers to the front matter
- [ ] Add the demonstration video link
- [ ] Confirm the architecture diagram appears with the Proposed Architecture section
- [ ] Confirm every textbook citation against a physical copy
- [ ] Proofread end to end
