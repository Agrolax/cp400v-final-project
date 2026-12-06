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

---

### 1.1 Scope of the investigation

This section examines the cloud architecture patterns in Chapters 13–15 of the
course textbook and assesses which ones are appropriate for a university
student service platform. The application profile that drives the assessment is
set out in full in the Assumptions section; the three characteristics that
matter most here are:

- **A sharp, predictable traffic peak.** Registration opens at a scheduled time
  and concentrates roughly ten times baseline traffic into a window of thirty to
  sixty minutes. The system is otherwise lightly loaded.
- **A strongly read-dominated workload.** We assume roughly twenty reads for
  every write: students browse the catalogue repeatedly and enroll once.
- **A correctness constraint on writes.** A course has a fixed number of seats.
  Two students must never be granted the same last seat, no matter how closely
  their requests arrive.

These three together explain most of the pattern selection that follows. The
first favours elasticity, the second favours caching and read replication, and
the third constrains how far the data tier can be decomposed.

---

### 1.2 Patterns central to the design

#### Workload Distribution  `[CITE: Erl Ch. 13, § ___]`

**How it works.** Incoming requests are spread across two or more identical
instances of a service by a load balancer placed in front of them. The balancer
tracks instance health and stops directing traffic to instances that fail their
check, so a failure removes capacity rather than causing errors.

**Main components.** A load balancer; two or more functionally identical
service instances; a health check the balancer can evaluate; and a mechanism for
adding or removing instances from the pool.

**Benefits.** No single instance is a throughput bottleneck or a single point
of failure. Capacity becomes a function of instance count, which can be changed
without redesigning the service.

**Limitations.** The balancer itself becomes a critical component and must be
made redundant in turn. More importantly, the pattern relieves pressure only at
the tier it is applied to: distributing requests across more application
instances does nothing if the bottleneck is the database behind them, and can
make it worse by increasing concurrent connections.

**Why it fits.** This pattern is the backbone of both the edge tier and the
application tier in our design. It is also the one part of the architecture the
prototype demonstrates directly: running `docker compose up -d --scale
backend=3` and repeatedly requesting `/api/health/whoami` returns three
distinct container hostnames, showing requests being distributed across
replicas. The limitation is equally visible in our design, which is why the
caching and read-replication patterns below are needed rather than optional.

#### Dynamic Scalability and Elastic Resource Capacity  `[CITE: Erl Ch. 13, § ___]`

**How it works.** An automated listener monitors resource usage against
pre-defined thresholds and provisions or releases capacity in response, without
human intervention. Scaling may be horizontal — adding instances — or vertical,
by allocating more resources to an existing instance.

**Main components.** A metrics source; scaling rules with thresholds and
cooldowns; a provisioning mechanism that can create and destroy instances; and
services able to tolerate instances appearing and disappearing.

**Benefits.** Capacity tracks demand, so the registration peak is absorbed
without paying for peak-sized infrastructure for the rest of the year. This is
the economic argument for cloud deployment in our case, and for a system that is
near-idle for most of the term it is a strong one.

**Limitations.** Three, all of which affect us. First, scaling is not
instantaneous: provisioning and health-checking a new instance takes on the
order of a minute, so a spike arriving in seconds is absorbed partly by
headroom provisioned in advance rather than by scaling itself. Second, the
pattern applies cleanly only to stateless components; anything holding
session state must either externalise it or be excluded from scaling. Third,
scaling the application tier increases pressure on shared downstream resources,
particularly database connections.

**Why it fits.** Our peak is large but predictable, which makes this pattern
unusually well suited. Because the peak is *scheduled*, we can combine reactive
autoscaling with pre-scaling ahead of the registration window, which addresses
the first limitation directly. The second limitation shaped the application
design rather than ruling the pattern out: our API tier holds no server-side
session state, using signed, expiring tokens instead, so any replica can serve
any request. That decision is what makes this pattern usable at all, and it is
implemented in the prototype.

#### Service Load Balancing  `[CITE: Erl Ch. 13, § ___]`

**How it works.** A specialised application of workload distribution in which
redundant implementations of a *cloud service* are balanced, with the balancing
logic positioned as part of the service architecture rather than as a general
network-level device in front of it.

**Main components.** Redundant service implementations; a balancer that is
service-aware rather than purely connection-aware; and service-level health
information.

**Benefits and limitations.** Being service-aware allows routing decisions
based on application-level information — the request path, the user's role, or
response codes from the instance — which a purely network-level balancer cannot
see. The cost is that the balancing logic is tied to the service and must be
maintained with it.

**Why it fits.** Our edge tier performs exactly this role: it inspects the
request path and applies different handling to `/api/auth/login` than to the
rest of the API, including a much tighter rate limit on the former. This is a
routing decision that depends on knowing what the request *means*, not merely
where it is going, and it is implemented in the prototype's Nginx
configuration.

#### Redundant Storage  `[CITE: Erl Ch. 13, § ___]`

**How it works.** A secondary storage device maintains a duplicate of the
primary's data. On failure of the primary, a failover mechanism redirects access
to the secondary, which assumes the primary role.

**Main components.** A primary storage device; a secondary; a replication
mechanism; and a failover control that detects failure and redirects access.

**Benefits.** A storage device failure stops being a data-loss event and
becomes a brief availability event. For a system holding student records, this
is not optional.

**Limitations.** The replication mode is a direct trade-off against our
recovery objectives. *Synchronous* replication confirms a write only once the
secondary has it, which bounds data loss to effectively zero but adds latency to
every single write — a cost paid continuously to protect against a rare event.
*Asynchronous* replication removes that latency but allows recent committed
writes to be lost if the primary fails before they replicate. A second
limitation is that automated failover can produce split-brain if the failure
detection is wrong, so it requires quorum or fencing.

**Why it fits.** Our assumed RPO is five minutes, and our tolerance for losing
a confirmed enrollment is low — a student told they are enrolled must stay
enrolled. We therefore propose a synchronous standby in a second availability
zone for the primary database, accepting the write-latency cost, and a separate
*asynchronous* read replica for reporting, where eventual consistency is
acceptable. The prototype implements neither: it runs a single database
instance on a named volume, which gives persistence but no redundancy.

#### Dynamic Failure Detection and Recovery  `[CITE: Erl Ch. 14, § ___]`

**How it works.** A watchdog monitors services, detects failure conditions, and
executes pre-defined recovery actions — restarting, replacing, or rerouting
around the failed component — escalating to human operators only when automated
recovery does not succeed.

**Main components.** A monitoring mechanism with a definition of "failed"; a
set of recovery actions; a notification and escalation path.

**Benefits.** Routine failures are handled in seconds without a human, which is
what makes an availability target like 99.9% achievable by the small operations
team we assumed.

**Limitations.** The pattern can only recover from failures it can *detect*,
and detection is harder than it appears. A naive check that only confirms a
process is listening will pass for a service that is running but returning
wrong answers, or one whose database has disappeared. Conversely, a check that
is too aggressive will restart healthy components during a downstream outage,
converting a partial failure into a total one.

**Why it fits.** This limitation directly shaped the prototype. We implement
two distinct checks rather than one: a **liveness** probe that reports only
whether the process itself is running, and a **readiness** probe that reports
whether the instance can actually serve requests, which requires the database to
answer. Stopping the database in testing produced exactly the intended
behaviour — readiness returned `503` so a load balancer would stop sending the
instance traffic, while liveness continued to pass so the orchestrator did
*not* restart otherwise-healthy application containers in a loop. When the
database returned, the API recovered without intervention. This is the clearest
case in the project of a textbook limitation driving a concrete implementation
decision.

---

### 1.3 Supporting patterns

#### Resource Pooling  `[CITE: Erl Ch. 13, § ___]`

Identical IT resources are grouped into pools maintained by a system that
ensures they stay synchronised. Pooling is what underlies every pattern above:
the instances a balancer distributes across, and the capacity an autoscaler
draws from, are pool members. Its benefit is efficient shared utilisation; its
limitation is that pooling implies multi-tenancy, and therefore that isolation
between tenants becomes a security property the consumer depends on but does not
control. For a system holding student personal information this is a genuine
consideration, and it is part of why our Phase 2 analysis treats the choice of
public cloud as a decision requiring justification rather than a default.

#### Zero Downtime and Non-Disruptive Service Relocation  `[CITE: Erl Ch. 14, § ___]`

Services are relocated or replaced without interrupting active users: new
instances are brought up and verified healthy before old ones are drained and
removed. The benefit is that updates stop requiring an outage window, which
matters for a system used continuously through a term. The limitation is that
it requires services to be stateless and to shut down gracefully — an instance
that is killed abruptly drops whatever it was doing. The prototype implements
the graceful side of this: the API handles `SIGTERM` by refusing new
connections, allowing in-flight requests to finish, and only then closing its
database pool.

#### Cloud Bursting  `[CITE: Erl Ch. 13, § ___]` — considered and rejected

On-premises resources are used as the baseline and burst into a cloud when a
pre-defined threshold is crossed, returning when demand falls. On the surface
this suits a workload that is idle most of the year and spikes sharply, which
describes ours exactly.

We reject it. Bursting means operating two environments — maintaining
compatibility, synchronising data, and testing a failover path used only a few
times a year. The complexity is justified when an organisation has substantial
sunk on-premises capacity it must continue to use. Under our assumptions, with a
small operations team and no such constraint, scheduled scaling within a single
cloud achieves the same elasticity at a fraction of the operational cost. We
include this pattern not because we use it but because rejecting it with a
reason is part of the architectural argument.

#### Elastic Network Capacity  `[CITE: Erl Ch. 15, § ___]` — optional, include if space allows

Network bandwidth and port capacity are provisioned dynamically in response to
demand. Relevant to us only at the edge during the registration window, and
largely handled for us by the managed load balancer and CDN rather than
configured directly. Mention briefly or omit; it is not load-bearing in our
design.

---

### 1.4 Service and deployment model choices

#### IaaS, PaaS or SaaS

We propose **managed, PaaS-leaning services** — a managed relational database,
a managed load balancer, and a managed container platform — with the
application itself packaged as containers we control.

*Alternative: pure IaaS.* Maximum control and the lowest unit cost, but we would
own operating system patching, database backups, replication configuration and
failover testing. Under our assumption of a small team running this alongside
other systems, that work would not reliably get done, and an un-tested failover
path is worse than no failover path.

*Alternative: pure SaaS.* Buying an off-the-shelf student information system is
genuinely the correct answer for many institutions, and it should be said so in
the report rather than dismissed. We exclude it because the project requires us
to design and build an architecture, not to procure one.

*The cost of our choice*, stated plainly: a premium over raw IaaS, reduced
control over tuning, and provider lock-in on the managed components. We judge
that premium to be the purchase of operational capacity we otherwise lack. That
justification depends entirely on the small-team assumption; with a larger
operations team the calculation changes and IaaS becomes defensible.

#### Public, private, hybrid or multi-cloud

We propose **public cloud, single region, multiple availability zones**.

*Private cloud* is the obvious counter-argument given that the data is student
personal information subject to provincial privacy legislation. We reject it on
capital cost and staffing: a private deployment meeting our availability target
requires redundant hardware in at least two sites and staff to operate it
continuously.

*Hybrid* is usually proposed to keep records on-premises while bursting compute
to a public cloud. It inherits the staffing problem above for the on-premises
half, while adding a network dependency between the halves.

*Multi-cloud* would raise the availability ceiling but roughly doubles the
operational surface — two sets of tools, two security models, two failure modes
— for a target that one provider's multi-availability-zone design already meets.
We reject it as disproportionate.

*Residual risks we accept and must name:* provider dependency, and the need to
fix data residency contractually rather than architecturally.

#### Containerisation and orchestration

Containers give an identical, version-pinned artifact from a developer laptop to
production, which removes an entire class of environment-drift failures. This is
not a theoretical claim in our case — it is what the prototype demonstrates, and
what allows a marker to reproduce our environment exactly from the repository.

Orchestration adds scheduling across nodes, rolling deployment, and
rescheduling of workloads away from failed hosts.

**An honest limitation.** Docker Compose, which the prototype uses, is *not* an
orchestrator. It restarts failed containers but schedules everything onto a
single host and cannot reschedule a workload elsewhere. This is precisely why
the host-failure scenario in our Phase 4 analysis is argued in writing rather
than demonstrated: the prototype has no second node for it to move to. The
limitation belongs to the prototype environment, not to the proposed design.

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

---

### Scenario 1 — Traffic increases by 10×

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

### Scenario 2 — A backend instance fails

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

### Scenario 3 — The database becomes unavailable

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

### Scenario 4 — A container is compromised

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

### Scenario 5 — A host or node becomes unavailable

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

- Architecture Investigation: 11 citation placeholder(s) still unresolved

- [ ] Add team names and student numbers to the front matter
- [ ] Add the demonstration video link
- [ ] Insert the architecture diagram after the Proposed Architecture section
- [ ] Confirm every textbook citation against a physical copy
- [ ] Proofread end to end
