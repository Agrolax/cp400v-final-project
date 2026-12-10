# Prototype demo script (Safdar) — short version

**Segment 4 — Live prototype, about 2.5 minutes.**
Say *built* vs *proposed* out loud. Never claim the prototype has HTTPS, SSO,
a standby database or backups.

Demo logins (local test accounts from the seed data):
- Student: `169045741` / `DemoPass123!`
- Advisor (Staff tab): `advisor.demo@wlu.ca` / `DemoPass123!`

---

## Before recording

1. Open **Docker Desktop** and wait for the whale icon in the menu bar to stop animating.
2. Open **Terminal** (Cmd + Space → type `Terminal` → Enter) and run:

```bash
cd ~/Developer/laurier/cp400v-final-project
```

```bash
docker compose up -d
```

3. Open three windows: the diagram (`docs/diagram/architecture.png`), the
   Terminal, and the browser at `http://localhost:8080`.
4. Don't practice logging in right before recording. Logins are rate-limited
   to about 4 a minute, and a 429 error on camera wastes a take.

---

## The demo

| # | Screen | Do | Say | Time |
|---|---|---|---|---|
| 1 | Diagram | Move the cursor Edge → App → Data | "Three tiers, three trust boundaries. The boxes with a blue dot run in our local prototype; the rest are the cloud deployment." | 0:20 |
| 2 | Terminal | `docker compose ps` | "Four containers, all healthy: the Nginx edge, the Node API, Postgres and Redis." | 0:15 |
| 3 | Browser | Log in as the student → **Enroll** in a course → point at the seat count → **Drop** | "A student enrolls. The seat count drops because that's a real write to the database. Dropping gives the seat back." | 0:40 |
| 4 | Browser | Click **Search** (empty box), then point at the green **cache: hit** badge (top-right of the catalogue) | "Repeat catalogue reads come from the Redis cache, so the database isn't hit every time." | 0:15 |
| 5 | Browser | **Sign out** → **Staff** tab → advisor login → click **Students** on a course | "Advisors don't enroll; they click a course to see who's in it. Students can't see rosters, and advisors can't enroll. The server checks the role, not just the page." | 0:25 |
| 6 | Terminal | `docker compose up -d --scale backend=3` | "Now I start three copies of the API…" | 0:10 |
| 7 | Browser | Click **Probe backend instances** | "…and requests land on different copies. Because the API keeps no state between requests, it scales out." | 0:15 |
| 8 | Diagram | Point at WAF + Load balancer, then Standby DB, then the Shared services row | "In the cloud deployment, the load balancer, standby database, single sign-on and backups are managed services from the provider. The prototype runs the core four (edge, API, database and cache) locally." | 0:15 |

**Total: about 2:35.**

---

## After recording

```bash
docker compose up -d --scale backend=1
```

When completely finished:

```bash
docker compose down
```

## If something goes wrong

| Problem | Fix |
|---|---|
| `Cannot connect to the Docker daemon` | Docker Desktop isn't running. Open it and wait for it to start. |
| Login shows **429** (too many requests) | Wait one minute and try again. |
| Probe shows only one hostname | Wait 10 seconds after step 6, then click again. |
| Page won't load | Run `docker compose ps`. All four containers should say `healthy`. |
