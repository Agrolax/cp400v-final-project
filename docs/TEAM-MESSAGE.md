# Message to send the team

Copy everything below the line. Replace the two bracketed bits first.

---

Hey — I've got our CP400V final project set up. Repo:
**https://github.com/Agrolax/cp400v-final-project**

**Topic:** University Student Service Platform (course registration — students
browse/enroll/drop, advisors see rosters). Easiest of the suggested domains and
it maps straight onto the required nginx + backend + database structure.

**The good news: the prototype is done and it works.** That's 15 of the 60
marks. Four containers (nginx edge, Node API, Postgres, Redis cache), all
tested end to end. I also ran all five required failure scenarios against it, so
our Phase 4 analysis is based on real results instead of guesses.

Also done: the architecture diagram, the README (that's a graded deliverable),
and a ~13-page draft of the full report.

**What's actually left — about 18 hours total:**

| Task | Time | Marks |
|---|---|---|
| A. Phase 1 investigation — add textbook citations | ~3h | 8 |
| B. Phase 2 — expand the draft, weave citations in | ~4h | 21 |
| C+D. Phase 4 — polish security + failure drafts | ~3h | 12 |
| E. Assemble, format, proofread, export | ~2h | — |
| F. Record + edit the 10–15 min video | ~3h | 4 |

Every section already has a draft. Nothing starts from a blank page.

**Proposed split** (swap if you'd rather — full version in `docs/TEAM-PLAN.md`):

- **[NAME]** — Task A (Phase 1 citations). Needs the textbook, so please start
  first.
- **[NAME]** — Task B (Phase 2)
- **[NAME]** — Tasks C + D (both Phase 4 sections)
- **[NAME]** — Task E (assembly + references + proofread) and runs the video edit

**Read this first:** `docs/report/FULL-REPORT-DRAFT.md` — that's the whole
report as it stands.
Same thing as an editable Google Doc (link = edit access):
https://docs.google.com/document/d/19a4P_fGdMzh14cf5DP4aV_m63Ib0HOrKaB1uqCP5-0Y/edit

Then read `docs/TEAM-PLAN.md` for the schedule and the video plan.

**Two important things:**

1. **I did not verify any textbook citations.** There are 11 `[CITE: ...]`
   placeholders in the Phase 1 section. Whoever takes Task A has to open
   Chapters 13–15 and confirm each one. I wrote the pattern explanations but I
   won't put section numbers in that I haven't checked — a wrong citation is
   worse than a general one. Don't submit with a `[CITE:` still in the file.
2. **Don't let anyone overclaim in the video.** The report carefully separates
   "implemented" from "proposed" — we have no TLS, one database instance, no
   backups, and DNS round-robin instead of proper health-aware load balancing.
   All of that is deliberate and documented. Saying it out loud is worth marks;
   getting caught overclaiming costs more than the limitation ever would.

**To run it yourself** (just needs Docker):

```
git clone https://github.com/Agrolax/cp400v-final-project
cd cp400v-final-project
cp .env.example .env
```

Then open `.env` and replace the three `CHANGE_ME` values with any random
strings — they're local-only. Then:

```
docker compose up --build
```

Open http://localhost:8080. Log in as `169045741` / `DemoPass123!` (student) or
`advisor.demo@wlu.ca` / same password (advisor). Verification commands are in
`README.md` section 4 — those are also exactly what we demo in the video.

**Never commit `.env`.** It's git-ignored, keep it that way. The brief says
explicitly not to submit real credentials.

**Timeline — due Wed Dec 10, 11:59pm:**

- **Sun 7th** — start your sections, especially Task A
- **Mon 8th** — all drafts done and pushed
- **Tue 9th am** — record the video segments (one person per segment, we stitch
  them, nobody needs to coordinate a single take)
- **Tue 9th pm** — edit video + proofread the report
- **Wed 10th midday** — final read, submit

Please don't leave the video to Wednesday. Re-recording one segment is 20
minutes; finding out on deadline day that the audio failed is fatal.

Work on a branch and open a PR rather than pushing to main. If you change
anything in `frontend/`, `backend/`, `db/` or `docker-compose.yml`, re-run the
checks in README section 4 — the prototype is 15 marks and it has to still work
on submission day.

Shout if anything doesn't run.
