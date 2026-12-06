# Phase 1 — Architecture Investigation  *(3–4 pages · 8 marks)*

> **Status: FULL DRAFT. One job left — the citations.**
>
> Every `[CITE: …]` marker below is a placeholder. Open Chapters 13–15, find the
> pattern, and replace the marker with the real chapter and section number. The
> pattern *names* are our best reading of the textbook's taxonomy but they have
> **not** been checked against a physical copy. If a pattern is named
> differently in the book, rename it here. If you cannot find it at all, either
> cite the chapter alone or cut the pattern and say in one line why it did not
> apply — a removed pattern with a reason still shows judgement.
>
> Do not submit this file with a `[CITE: …]` marker still in it.

---

## 1.1 Scope of the investigation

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

## 1.2 Patterns central to the design

### Workload Distribution  `[CITE: Erl Ch. 13, § ___]`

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

### Dynamic Scalability and Elastic Resource Capacity  `[CITE: Erl Ch. 13, § ___]`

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

### Service Load Balancing  `[CITE: Erl Ch. 13, § ___]`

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

### Redundant Storage  `[CITE: Erl Ch. 13, § ___]`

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

### Dynamic Failure Detection and Recovery  `[CITE: Erl Ch. 14, § ___]`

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

## 1.3 Supporting patterns

### Resource Pooling  `[CITE: Erl Ch. 13, § ___]`

Identical IT resources are grouped into pools maintained by a system that
ensures they stay synchronised. Pooling is what underlies every pattern above:
the instances a balancer distributes across, and the capacity an autoscaler
draws from, are pool members. Its benefit is efficient shared utilisation; its
limitation is that pooling implies multi-tenancy, and therefore that isolation
between tenants becomes a security property the consumer depends on but does not
control. For a system holding student personal information this is a genuine
consideration, and it is part of why our Phase 2 analysis treats the choice of
public cloud as a decision requiring justification rather than a default.

### Zero Downtime and Non-Disruptive Service Relocation  `[CITE: Erl Ch. 14, § ___]`

Services are relocated or replaced without interrupting active users: new
instances are brought up and verified healthy before old ones are drained and
removed. The benefit is that updates stop requiring an outage window, which
matters for a system used continuously through a term. The limitation is that
it requires services to be stateless and to shut down gracefully — an instance
that is killed abruptly drops whatever it was doing. The prototype implements
the graceful side of this: the API handles `SIGTERM` by refusing new
connections, allowing in-flight requests to finish, and only then closing its
database pool.

### Cloud Bursting  `[CITE: Erl Ch. 13, § ___]` — considered and rejected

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

### Elastic Network Capacity  `[CITE: Erl Ch. 15, § ___]` — optional, include if space allows

Network bandwidth and port capacity are provisioned dynamically in response to
demand. Relevant to us only at the edge during the registration window, and
largely handled for us by the managed load balancer and CDN rather than
configured directly. Mention briefly or omit; it is not load-bearing in our
design.

---

## 1.4 Service and deployment model choices

### IaaS, PaaS or SaaS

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

### Public, private, hybrid or multi-cloud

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

### Containerisation and orchestration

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
