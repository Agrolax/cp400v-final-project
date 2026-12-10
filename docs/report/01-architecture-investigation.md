# Phase 1 — Architecture Investigation  *(3–4 pages · 8 marks)*

> **Status: TRIMMED DRAFT.** Condensed so the section fits the 3–4 page
> target. Confirm every section number against the textbook before submitting.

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

## Workload distribution and service load balancing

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

## Dynamic scalability and elastic resource capacity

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

## Redundant storage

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

## Failure detection and recovery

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

## Zero downtime and service relocation

Zero downtime (Section 14.5) and nondisruptive service relocation
(Section 14.4) move or replace services without interrupting users. New
instances are started and confirmed healthy before old ones are removed.
Updates then do not need an outage window, which matters because the platform
is used throughout the term. Services must be stateless and must shut down
gracefully, because an instance stopped abruptly drops the work it was doing.

The prototype implements graceful shutdown. When the API receives `SIGTERM`,
it stops accepting new connections, finishes requests already in progress,
and then closes its database connections.

## Virtual private cloud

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

## Security controls

Security controls in the textbook support this design. Security groups
(Section 10.4) restrict which traffic may enter each tier. Encryption in
transit and at rest (Section 10.1) protects student records. Single sign-on
(Section 10.6) and multi-factor authentication for staff (Section 10.11)
reduce the risk from stolen passwords. Logging (Section 11.6) records
sign-in and enrollment changes. These controls fit because the platform
holds personal information (A5). The prototype implements password hashing,
role checks, and audit logging. Single sign-on, multi-factor authentication,
and encryption in transit are proposed for the cloud deployment.

## Cloud bursting, considered and rejected

Cloud bursting (Section 13.6) runs normal load on an organisation's own
servers and moves extra demand into a public cloud when a threshold is
crossed. That appears to suit a system that is quiet most of the year and
spikes at registration (A1).

It is rejected here. Running two environments, keeping their data
synchronised, and testing a failover path used only a few times a year is too
much for a small team (A6). Bursting is justified when existing on-premises
capacity must stay in use. Scheduled scaling in one cloud gives the same
elasticity with less operational cost.

## Assumptions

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
