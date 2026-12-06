# Phase 1 — Architecture Investigation  *(3–4 pages · 8 marks)*

> **Status: OUTLINE — needs writing against the textbook.**
> This file lists the patterns to cover and what to say about each. The pattern
> names are our starting list; **open Chapters 13–15 and confirm the name and
> section number of every one before you cite it.** Do not cite a section you
> have not read. If you cannot locate a pattern, cite the chapter, or drop the
> pattern and say why it did not apply.

## How to write each pattern (the marker is looking for all four)

For every pattern, in this order:

1. **How it works** — the mechanism, in two or three sentences.
2. **Main components** — what pieces it needs.
3. **Benefits and limitations** — both. A pattern with no stated limitation
   reads as uncritical.
4. **Why it fits (or does not fit) a student service platform** — tie it to our
   assumptions in `05-assumptions.md`: the 10× registration peak, the 20:1
   read:write ratio, the 99.9% target.

Roughly 300–400 words per pattern gets you to 3–4 pages across 6–7 patterns.

---

## Patterns to cover

### Core — these carry the design, write them in full

**1. Workload Distribution** *(Ch. 13 — verify section)*
A load balancer spreads requests across redundant instances of the same
service. Needs: the balancer, two or more identical instances, a health check.
Benefit: no single instance is a bottleneck or a single point of failure.
Limitation: the balancer itself becomes critical, and it does nothing for a
bottleneck further down, such as the database.
→ This is the edge tier and the API tier in our design, and it is implemented
in the prototype (`--scale backend=3`).

**2. Dynamic Scalability / Elastic Resource Capacity** *(Ch. 13 — verify)*
An automated listener watches usage and adds or removes instances against
pre-set thresholds. Needs: metrics, scaling rules, a provisioning mechanism.
Benefit: the 10× registration peak is absorbed without paying for it all year.
Limitation: scaling takes time, so a sudden spike is partly absorbed by
over-provisioned headroom rather than by scaling itself; and the pattern only
helps stateless components.
→ Argue explicitly *why our API tier is stateless* — that is what makes this
pattern usable at all.

**3. Service Load Balancing** *(Ch. 13 — verify)*
Distinguish this from pattern 1: balancing across redundant *copies of a
service*, often with the balancer embedded in the service architecture. Explain
how it differs from a general workload balancer and which one we are actually
applying.

**4. Redundant Storage** *(Ch. 13 — verify)*
A secondary storage device replicates the primary and takes over on failure.
Needs: a replica, a replication mechanism, a failover trigger. Benefit: a
storage failure does not lose data. Limitation: synchronous replication costs
write latency; asynchronous replication risks losing recent writes — tie this
directly to our RPO ≤ 5 minutes assumption.
→ This is the primary/standby pair in the design.

**5. Dynamic Failure Detection and Recovery** *(Ch. 14 — verify)*
A watchdog monitors services and responds to failures automatically, escalating
to a human when it cannot. Benefit: no human in the loop for a single instance
failure. Limitation: it can only recover from failures it is able to detect —
a service that is up but returning wrong answers passes a naive check.
→ Connect to the **liveness vs. readiness** distinction we implemented, and to
what we observed when the database was stopped (liveness passed, readiness
failed, no restart loop).

### Supporting — one solid paragraph each

**6. Resource Pooling** *(Ch. 13 — verify)* — how shared pools underlie
everything above, and why pooling implies multi-tenancy risk.

**7. Zero Downtime / Non-Disruptive Service Relocation** *(Ch. 14 — verify)* —
rolling deployment during a term; why it needs stateless services and graceful
shutdown (which the prototype implements: `SIGTERM` handling in `server.js`).

**8. Cloud Bursting** *(Ch. 13 — verify)* — mention and then **argue against
it** for us. Deliberately rejecting a pattern with a reason shows judgement and
is cheap marks. Our peak is predictable and scheduled, so scheduled scaling on
one cloud is simpler than bursting across two.

### Optional, only if you have room

**9. Elastic Network Capacity** *(Ch. 15 — verify)* — bandwidth scaling at the
edge during registration.

**10. Multipath Resource Access / Redundant Physical Connection** *(Ch. 15 —
verify)* — network-level redundancy under the availability target.

---

## Service model and deployment model

Short subsection, but the brief lists it, so do not skip it.

**IaaS / PaaS / SaaS.** We use **PaaS-leaning managed services** (managed
database, managed load balancer, managed container platform) with the
application itself as containers. Argue it: a small operations team (see
assumptions) cannot patch and tune database servers; the premium over raw IaaS
buys operational capacity we do not otherwise have. State the cost: less
control, and provider lock-in on the managed pieces.

Rejected alternatives, with reasons:
* *Pure IaaS* — most control, lowest unit cost, but we would own patching,
  backups, replication and failover. Not viable for the team we assumed.
* *Pure SaaS* (buying an off-the-shelf student information system) — genuinely
  the right answer for many institutions. Rejected here because the project
  requires us to design and build an architecture.

**Public / private / hybrid / multi-cloud.** We propose **public cloud,
single region, multiple availability zones**.
* *Private* — attractive for student personal information, but the capital cost
  and the need to staff it around the clock do not fit our assumptions.
* *Hybrid* — the usual argument is keeping records on-premises. We would need to
  justify the added network complexity and the two operating models; we do not
  think the data classification requires it.
* *Multi-cloud* — doubles the operational surface for an availability target
  (99.9%) that one provider's multi-AZ design already meets. Rejected.

**Containerisation and orchestration.** Containers give us the identical
artifact from a laptop to production — which is exactly what the prototype
demonstrates. Orchestration adds scheduling, rolling deploys and rescheduling
onto healthy nodes. Be honest: Docker Compose is *not* an orchestrator, which is
why the host-failure scenario in Phase 4 is argued rather than tested.
