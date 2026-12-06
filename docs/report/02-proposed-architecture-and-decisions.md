# Phase 2 — Proposed Architecture and Decisions  *(4–5 pages · 12 + 9 marks)*

> **Status: SUBSTANTIAL DRAFT.** The architecture and the reasoning are settled
> — they are what the prototype actually implements. What is still needed:
> textbook citations woven into §2 (tag each pattern as it appears), and a pass
> to expand the prose. Verify every claim against
> `../../docker-compose.yml` before submitting; if the config changes, this
> section changes.

## 2.1 Requirements the architecture must meet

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

## 2.2 The architecture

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

## 2.3 Architecture decisions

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

### The trade-off worth writing a full paragraph about

**Managed services versus control.** Every managed choice above trades money
and control for operational capacity. That is defensible under R9 and only
under R9: with a larger operations team the calculus changes, and a
self-managed stack on IaaS would be cheaper at this scale. Say this explicitly.
A decision presented as unconditionally correct reads as unconsidered; a
decision presented with the condition that makes it correct reads as
engineering.

## 2.4 How the prototype maps onto this design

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
