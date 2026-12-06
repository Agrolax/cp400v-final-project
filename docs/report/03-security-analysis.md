# Phase 4 — Security Analysis  *(1–2 pages · 6 marks)*

> **Status: DRAFT, grounded in the prototype.** Every "implemented" claim below
> was verified by running it. Re-run the checks in `README.md` §4 before
> submitting, and tighten the prose — this draft is dense and will read better
> with the risk/control pairs expanded slightly.
>
> The brief asks for: the risk, the recommended control, and which controls are
> implemented versus proposed. The table does all three. For image security,
> discuss trusted sources and updates — a scan report is **not** required.

## Summary table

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

## Three points worth a paragraph each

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
