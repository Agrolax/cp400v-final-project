# Assumptions

Everything below is an assumption we made for this project, not a figure taken
from any source. These numbers drive the sizing, scaling and availability
decisions in the design, so they are stated once here and referred back to.

## Scale and usage

| Assumption | Value | Why we chose it |
|---|---|---|
| Registered students | ~12,000 | Comparable to a mid-sized Canadian university |
| Staff and advisors | ~400 | Roughly one advisor per 30 students |
| Concurrent users, normal term | ~150 | Course browsing is occasional, not continuous |
| Concurrent users, peak | ~1,000 | Registration opening is the worst case |
| Peak multiplier | ~10× baseline | Registration day concentrates a term's traffic into minutes |
| Read:write ratio | ~20:1 | Students browse far more than they enroll |
| Peak duration | 30–60 minutes | Registration windows open by year/program |

## Data

| Assumption | Value | Why |
|---|---|---|
| Relational data | < 50 GB | Students, courses, enrollments and history are small, structured rows |
| Object storage | ~2 TB, growing ~300 GB/year | Transcripts, letters and uploaded documents |
| Retention | 7 years after graduation | Typical institutional record-retention policy |
| Data classification | Personal information under provincial privacy law | Student records are not public data |

## Availability and recovery

| Assumption | Target | Why |
|---|---|---|
| Availability | 99.9% during term (~43 min/month) | An outage blocks registration but is not life-safety critical |
| Availability, registration window | 99.99% | The cost of downtime is concentrated here |
| RPO (max acceptable data loss) | ≤ 5 minutes | A lost enrollment must be re-done by a student, not silently dropped |
| RTO (max acceptable downtime) | ≤ 30 minutes | Within one registration window |
| Planned maintenance | Outside term, announced | Students tolerate scheduled, not surprise, downtime |

## Operating context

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

## What we deliberately left out of scope

Fees and payments, grade entry and transcripts of record, timetable conflict
resolution, and the mobile application. They would not change the architectural
shape of the system, and including them would have made the prototype too large
to build and demonstrate.
