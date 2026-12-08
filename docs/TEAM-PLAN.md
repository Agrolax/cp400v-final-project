# Team plan — work split, video script, and schedule

**Deadline: Wednesday 10 December 2026, 11:59 p.m. ET.**
Written 6 December, schedule revised **Monday 8 December** — about two and a
half working days left. The work split below has not changed; only §4 has.

---

## 1. Where things stand

**Done and verified (no further work needed):**

- The whole prototype: four containers, all healthy, all tested end to end.
- The architecture diagram — `docs/diagram/architecture.svg` / `.png`, plus
  editable Mermaid source.
- `README.md` — setup, verification commands, security controls, limitations,
  troubleshooting. This is a graded deliverable and it is finished.
- `docs/report/05-assumptions.md` — complete.
- All five failure scenarios actually run against the prototype; observations
  recorded in `docs/report/04-*.md`.
- **A ~13-page draft of the entire report**, assembled at
  `docs/report/FULL-REPORT-DRAFT.md`. Every section has prose; none starts from
  a blank page.

**Still to do — this is the whole remaining job:**

| # | Task | Effort | Marks at stake |
|---|---|---|---|
| A | Phase 1 investigation — resolve the 11 `[CITE: …]` placeholders against the textbook | ~3 h | 8 |
| B | Expand Phase 2 draft + weave in citations | ~4 h | 12 + 9 |
| C | Polish Phase 4 security draft | ~1.5 h | 6 |
| D | Polish Phase 4 scalability/failure draft | ~1.5 h | 6 |
| E | Assemble, format and proofread the single report document | ~2 h | — |
| F | Record and edit the 10–15 minute video | ~3 h | 4 |

Every section is drafted. Task A is the only one blocked on something outside
the repository — a physical copy of the textbook — so **whoever takes it should
start first.** The prose is written; the job is confirming each pattern's
chapter and section number and replacing the placeholder.

---

## 2. Suggested split (four people)

Adjust to taste, but keep A on its own — it is the long pole.

| Person | Owns | Video segment |
|---|---|---|
| **1** | Task A — Phase 1 citations (blocked on the textbook, start first) | Segment 2: patterns and why they fit |
| **2** | Task B — Phase 2 design and decisions | Segment 3: walking the diagram |
| **3** | Tasks C + D — both Phase 4 sections | Segment 5: security and failure scenarios |
| **4** | Task E — assembly, formatting, references, proofread; runs the video edit | Segments 1 and 6: intro and wrap-up |

**Whoever owns the repo also owns Segment 4** (the live prototype demo), since
that person has the stack running. If that is Person 4, swap Segment 5 to
Person 1 so nobody has two live segments back to back.

### If you are three people

Merge Person 4's job into Person 2 (design and assembly go together naturally),
and have Person 3 take the intro and wrap-up.

---

## 3. Video plan — 10 to 15 minutes

The brief gives 4 marks for the demonstration and asks you to *demonstrate and
defend* the design. Defending it matters as much as showing it runs.

**Record in segments, one person per segment, then stitch.** Nobody has to
coordinate a single take, and a bad segment is re-recorded alone. Screen
recording with voice-over is fine; faces are not required.

| # | Segment | Who | Time | Content |
|---|---|---|---|---|
| 1 | Intro | P4 | 0:45 | Team, the application, the central question, what you will show |
| 2 | Investigation | P1 | 2:30 | The 3–4 patterns that actually shaped the design. One sentence each on mechanism, then why it fits a registration peak. **Do not read the report aloud** — pick the patterns that earned their place |
| 3 | Architecture walkthrough | P2 | 3:00 | The diagram on screen. Trace one request end to end. Then the three trust boundaries. Then two decisions with their alternatives — managed database vs self-managed, and why not serverless |
| 4 | Live prototype | repo owner | 3:30 | **See the run sheet below** |
| 5 | Security + failure | P3 | 3:00 | Three implemented controls and three proposed, and why the split falls where it does. Then the five failure scenarios — show the two you can run live, argue the rest |
| 6 | Limitations + wrap | P4 | 1:15 | What the prototype deliberately does not do and why; what you would build next; close on the central question |
|  | **Total** | | **14:00** | Leaves room — do not run over 15 |

### Segment 4 run sheet (rehearse this once before recording)

Have the stack already built. Start from `docker compose up -d` so there is no
dead air waiting for a build.

1. `docker compose ps` — four containers, all healthy. Name the three required
   tiers as you point at them.
2. Browser at `localhost:8080` — sign in as the student, enroll in a course,
   show the seat count drop, drop it again.
3. Point out the `cache: hit` badge after a second catalogue load. Explain what
   it means in one sentence.
4. **Show something failing.** Sign out, then hit a login wall:
   `for i in $(seq 1 10); do curl ... ; done` → the 429s. Rate limiting is
   visible, fast, and more convincing than describing it.
5. Sign in as the advisor, load a roster. Then explain that the student token
   gets a 403 on the same route — run it.
6. `docker compose ps` again: only the frontend publishes a port.
   `nc -z localhost 5432` fails. The database is not reachable from the host.
7. `docker compose up -d --scale backend=3`, then the **Probe backend
   instances** button — three hostnames. That is horizontal scaling, live.
8. `docker compose stop db` → readiness goes 503, liveness stays alive. Say why
   that distinction exists. `docker compose start db` → it recovers on its own.

That is the strongest four minutes available and it maps directly onto the
marked components. The full command list is in `README.md` §4.

### Three things that cost marks and are easy to avoid

- **Reading slides aloud.** Show the running system and talk over it.
- **Claiming the prototype does something it does not.** Say "implemented" and
  "proposed" out loud, the same way the report does. A marker who catches an
  overclaim discounts everything else.
- **Running over 15 minutes.** Time each segment before stitching.

---

## 4. Schedule

Revised 8 December. Two and a half days left, so the drafting and the recording
now overlap — the video cannot slide to Wednesday.

| When | What | Who |
|---|---|---|
| **Mon 8 Dec — today** | A, B, C and D all run in parallel. Push whatever you have by tonight, finished or not | P1, P2, P3 |
| | P4 builds the reference list and starts assembly from the current draft | P4 |
| **Tue 9 Dec, a.m.** | All four sections final and pushed. Everyone reads the other sections | all |
| **Tue 9 Dec, p.m.** | Rehearse Segment 4 once, then record all six segments | all |
| **Tue 9 Dec, evening** | P4 stitches and edits the video. Everyone proofreads the assembled report | all |
| **Wed 10 Dec, midday** | Export the PDF, final read-through, submit. Not at 11 p.m. | P4 |

**If Task A stalls on textbook access.** The 11 `[CITE: …]` placeholders need
chapter and section numbers from Erl, chapters 13–15. If nobody has the book or
the library e-copy by Monday night, cite at **chapter** level and say so — a
chapter-level citation is defensible, an invented section number is academic
misconduct and a marker who checks one will check them all. Flag it in the
assumptions section rather than guessing.

## 5. Working in this repo

```bash
git clone <repo-url>
cd cp400v-final-project
cp .env.example .env     # then fill in the three CHANGE_ME values
docker compose up --build
```

- **Never commit `.env`.** It is git-ignored; keep it that way.
- Work on a branch, open a pull request, do not push to `main` directly.
- Report edits go in the **per-section** files `docs/report/0*.md`, never in
  `FULL-REPORT-DRAFT.md` — that file is generated and your edits would be
  overwritten. Regenerate it with `python3 docs/report/assemble.py` after you
  edit a section; it also reports how many citation placeholders are left.
- Keep everything in Markdown until the final export, so merges do not conflict
  the way `.docx` files do.
- If you change anything under `frontend/`, `backend/`, `db/` or
  `docker-compose.yml`, re-run the verification steps in `README.md` §4 and say
  so in the pull request. The prototype is 15 marks — it must still work on
  submission day.

## 6. Submission checklist

- [ ] Report (PDF or Word): investigation, design + decisions, security,
      scalability/failure, assumptions, references
- [ ] Architecture diagram — `docs/diagram/architecture.png`
- [ ] Prototype source, Dockerfiles, `docker-compose.yml`
- [ ] `README.md` with setup and verification instructions
- [ ] Demonstration video, 10–15 minutes
- [ ] **No real credentials anywhere** — the brief says so explicitly.
      `.env` must not be in the submission; `.env.example` must be
- [ ] Every section separates sourced claims from assumptions
- [ ] Every control separates implemented from proposed
- [ ] Fresh-clone test: clone to a new folder, `cp .env.example .env`, fill it
      in, `docker compose up --build`, and confirm it comes up clean
