# Prototype demo script (Safdar)

**Your owned deliverables (from the Google Doc owner table):** Working Prototype, Architecture Diagram, README.  
**Video segment you own:** Segment 4 — Live prototype (~3:30). You can also open with 20s on the diagram since you own that.

Target total for your part: **about 3.5–4.5 minutes**. Do not overclaim — say *implemented* vs *proposed* out loud.

Demo credentials:
- Student: `169045741` / `DemoPass123!`
- Advisor (Staff): `advisor.demo@wlu.ca` or employee ID `169045742` / same password

Before recording: `docker compose up -d` (already built). Have a terminal and browser ready.

---

## 0. Optional opener — architecture diagram (20–30s)

**Show:** `docs/diagram/architecture.png` (or SVG).

**Say:**
> This is the architecture we propose for a university student service platform — course registration with student and advisor roles. Three tiers, three trust boundaries, plus shared services. The boxes with a blue dot are the ones running in our local prototype; the rest are part of the cloud deployment. I’m going to demo the implemented parts live.

---

## 1. Healthy four-container stack (25s)

**Show:** Terminal.

```bash
docker compose ps
```

**Say:**
> Four containers, all healthy: Nginx at the edge — that’s frontend — the Node API, Postgres, and Redis. That maps to the three required tiers: edge, application, and data.

Point at the STATUS column while you name them.

---

## 2. Student flow — enroll / drop (60–70s)

**Show:** Browser → `http://localhost:8080`

1. Login as student (`169045741`).
2. Open catalogue, enroll in one open course.
3. Point at seat count dropping.
4. Drop the course again (optional but clean).

**Say:**
> Student signs in, browses the catalogue, enrolls. Seat count updates — that’s a real write through the API into Postgres, not a fake UI. Dropping releases the seat again.

Keep clicks slow enough to read on camera. Do not narrate every field.

---

## 3. Cache hit (20s)

**Show:** Reload catalogue (or leave and come back so the second load is cached). Point at the `cache: hit` / `X-Cache: HIT` badge if visible in UI; otherwise one curl is fine:

```bash
curl -sI -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/courses | grep -i x-cache
```

**Say:**
> Second catalogue load is a cache hit from Redis. The database is not hit on every read — that matters when registration traffic spikes.

---

## 4. RBAC — advisor roster + student 403 (40s)

**Show:**
1. Browser: Staff portal → advisor login → open **Course roster**.
2. Terminal: reuse a *student* token against the roster route (exact command in README §4) → **403**.

**Say:**
> Advisors can see rosters. The same route with a student token returns 403. Authorization is enforced in the API, not just hidden in the UI.

---

## 5. Rate limiting — show something failing (35s)

**Show:** Terminal (do this *after* the advisor step — logins stay blocked ~1–2 min afterwards):

```bash
B=http://localhost:8080
for i in $(seq 1 10); do
  curl -s -o /dev/null -w "%{http_code} " -X POST $B/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"identifier":"nobody@example.com","password":"Whatever123"}'
done; echo
```

**Say:**
> Login is rate-limited at the Nginx edge. The first few are normal 401 rejections, then the edge starts returning 429s. That’s an implemented abuse control, not a slide claim.

---

## 6. Network isolation (25s)

**Show:**

```bash
docker compose ps
# only frontend publishes a host port
nc -z -G 2 localhost 5432; echo $?   # prints 1 = refused
```

**Say:**
> Only the edge publishes a port to the host. Postgres is not reachable from outside the Docker network — that’s tier isolation in the prototype.

---

## 7. Horizontal scaling (35s)

**Show:**

```bash
docker compose up -d --scale backend=3
```

Then click **Probe backend instances** in the UI (or curl `/api/health/whoami` repeatedly).

**Say:**
> Three backend replicas. Requests land on different hostnames — that’s horizontal scaling of the stateless API tier. In the proposed design a managed load balancer would also do health-aware routing; here Compose gives us DNS round-robin, which is a known prototype limit.

---

## 8. Readiness vs liveness (40s)

**Show:**

```bash
docker compose stop db
curl -s http://localhost:8080/api/health/ready   # expect 503
curl -s http://localhost:8080/api/health/live    # still ok
docker compose start db
# wait a few seconds, ready recovers
```

**Say:**
> Stop the database: readiness fails so a load balancer would drain traffic; liveness still passes so we don’t restart healthy app containers in a loop. Bring the DB back and it recovers without redeploying. That distinction came straight from the failure analysis.

---

## Close your segment (15s)

**Say:**
> So the prototype shows the tiers, auth and RBAC, caching, rate limits, isolation, scaling, and health checks. What it deliberately does *not* show — TLS, multi-AZ database, backups, real cloud orchestration — is marked proposed in the report and on the diagram.

Stop. Hand off to whoever does security/failure narrative if they need more depth; you already showed the live evidence.

---

## Do / don’t

| Do | Don’t |
|---|---|
| Say “implemented” vs “proposed” | Claim TLS, multi-AZ, or K8s |
| Show failures (429, 403, 503) | Only happy-path clicks |
| Keep under ~4.5 min | Read the report aloud |
| Use README §4 commands if you forget one | Commit or show `.env` secrets |

## After recording cleanup

```bash
docker compose up -d --scale backend=1
docker compose start db   # if still stopped
docker compose down       # when fully done
```
