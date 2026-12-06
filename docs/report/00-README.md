# Report working folder

The final submission is **one report document** (PDF or Word). These Markdown
files are the working drafts; paste them together, format them, and export.

## Section map and page targets

| File | Report section | Target | Marks | Owner |
|---|---|---|---|---|
| `01-architecture-investigation.md` | Phase 1 — Architecture Investigation | 3–4 pages | 8 | _TBD_ |
| `02-proposed-architecture-and-decisions.md` | Phase 2 — Design + Decisions | 4–5 pages | 12 + 9 | _TBD_ |
| `03-security-analysis.md` | Phase 4 — Security | 1–2 pages | 6 | _TBD_ |
| `04-scalability-and-failure-analysis.md` | Phase 4 — Scalability/Failure | 1–2 pages | 6 | _TBD_ |
| `05-assumptions.md` | Folded into Phases 1–2 | ~0.5 page | — | done |
| `06-references.md` | References | — | — | all |

Two files in this folder are **generated, not edited**:

- `FULL-REPORT-DRAFT.md` — the whole report assembled into one document. This
  is the file to read, review and send around. Never edit it directly; your
  changes are lost on the next regeneration.
- `assemble.py` — regenerates it: `python3 assemble.py`. It strips the editor
  notes, fixes the heading levels, and reports any `[CITE: …]` placeholders and
  unfinished sections that remain.

Also submitted: the architecture diagram (`../diagram/architecture.png`), the
prototype source, `docker-compose.yml`, the Dockerfiles, the root `README.md`,
and the 10–15 minute demonstration video.

## Two rules that affect marks

**1. Separate sourced claims from assumptions.** The brief asks for this
explicitly. Every architectural claim is one of:

* *Supported by the textbook* — cite the chapter/section, e.g.
  "the workload distribution architecture (Erl, Ch. 13)".
* *An assumption we made* — say so, e.g. "we assume a registration-day peak of
  roughly ten times baseline traffic."

Use the phrasing from the brief: "The proposed architecture uses a
load-balancing pattern discussed in the textbook [section]. For this project, we
assume the application must support 1,000 concurrent users."

**2. Separate implemented from proposed.** Every control and capability is
either implemented in the prototype or proposed for cloud deployment. The
drafts below already tag each one; keep the tags when you edit.

## Citations — read before writing Section 01

The textbook is *Cloud Computing: Concepts, Technology, Security &
Architecture*, 2nd ed. (Erl & Barceló Monroy), Chapters 13–15.

The pattern **names** listed in `01-architecture-investigation.md` are our
starting list. **Verify every chapter and section number against your own copy
before submitting.** Do not cite a section number you have not opened. A wrong
citation is worse than a general one — if you cannot find the exact section,
cite the chapter.
