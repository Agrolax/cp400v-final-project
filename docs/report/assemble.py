#!/usr/bin/env python3
"""Assemble the section files into one report draft.

    python3 assemble.py            # writes FULL-REPORT-DRAFT.md
    python3 assemble.py --keep-notes   # keep the "> Status:" editor notes

The per-section files stay the single source of truth so two people editing
different sections never conflict. Regenerate after any section edit.
"""
import argparse
import datetime as dt
import pathlib
import re

HERE = pathlib.Path(__file__).parent
OUT = HERE / "FULL-REPORT-DRAFT.md"

SECTIONS = [
    ("01-architecture-investigation.md",          "Architecture Investigation"),
    ("02-proposed-architecture-and-decisions.md", "Proposed Architecture and Decisions"),
    ("05-assumptions.md",                         "Assumptions"),
    ("03-security-analysis.md",                   "Security Analysis"),
    ("04-scalability-and-failure-analysis.md",    "Scalability and Failure Analysis"),
    ("06-references.md",                          "References"),
]

FRONT = """# Cloud Architecture Investigation, Design and Prototype
## University Student Service Platform

**CP400V — Cloud Computing · Final Project**

| | |
|---|---|
| Team | Grewal, Uzair; Ishaq, Moeez; Qazi, Emaad; Ristic, Alexander; Shukur, Safdar Md Abdus |
| Submitted | 10 December 2026 |
| Prototype repository | https://github.com/Agrolax/cp400v-final-project |
| Demonstration video | _add link_ |

---

### Central question

How would we design a cloud architecture for a university student service
platform, and why are the selected cloud technologies appropriate?

### How to read this report

Two distinctions are maintained throughout, because the project brief asks for
both:

1. **Sourced versus assumed.** Claims drawn from the course textbook carry a
   citation. Everything else is an assumption we made, collected in the
   Assumptions section and labelled as such wherever it is used.
2. **Implemented versus proposed.** The working prototype implements part of
   the proposed architecture. Every capability and every security control is
   marked as one or the other. Nothing proposed is described as if it were
   built.

A working prototype accompanies this report. Setup and verification
instructions are in the repository `README.md`; the architecture diagram is
`docs/diagram/architecture.png`.

---
"""


def strip_notes(text: str) -> str:
    """Remove leading '> ' editor-note blocks and the status heading line."""
    lines, out, in_note = text.splitlines(), [], False
    for line in lines:
        if line.startswith("> "):
            in_note = True
            continue
        if line.strip() == ">" and in_note:
            continue
        if in_note and not line.strip():
            in_note = False
            continue
        in_note = False
        out.append(line)
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--keep-notes", action="store_true")
    args = ap.parse_args()

    parts, todo = [FRONT], []
    for n, (fname, title) in enumerate(SECTIONS, start=1):
        path = HERE / fname
        if not path.exists():
            parts.append(f"\n## {n}. {title}\n\n**MISSING — `{fname}` not found.**\n")
            todo.append(f"{title}: file missing")
            continue
        body = path.read_text()
        # count outstanding citation placeholders before stripping anything
        cites = len(re.findall(r"\[CITE:", body))
        if cites:
            todo.append(f"{title}: {cites} citation placeholder(s) still unresolved")
        if "Status: OUTLINE" in body:
            todo.append(f"{title}: still an outline, needs writing")
        if not args.keep_notes:
            body = strip_notes(body)
        # drop the file's own H1 (it carries the marks/pages annotation)
        body = re.sub(r"^#\s+.*?\n", "", body, count=1)
        # demote every remaining heading one level so it nests under the
        # section heading this script adds
        body = re.sub(r"^(#{1,5})(\s)", r"#\1\2", body, flags=re.M)
        body = body.strip()
        parts.append(f"\n## {n}. {title}\n\n{body}\n\n---\n")
        if fname == "02-proposed-architecture-and-decisions.md" and "../diagram/architecture.png" not in body:
            parts.append("\n![Proposed cloud architecture](../diagram/architecture.png)\n")

    status = "\n".join(f"- {t}" for t in todo) or "- none"
    parts.append(
        "\n## Outstanding before submission\n\n"
        "*(This block is generated. Delete it before you export the final "
        "document.)*\n\n"
        f"{status}\n\n"
        "- [ ] Add student numbers to the front matter\n"
        "- [ ] Add the demonstration video link\n"
        "- [ ] Confirm the architecture diagram appears with the Proposed Architecture section\n"
        "- [ ] Confirm every textbook citation against a physical copy\n"
        "- [ ] Proofread end to end\n"
    )

    OUT.write_text("\n".join(parts))
    stamp = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    words = len(OUT.read_text().split())
    print(f"wrote {OUT.name} — {words} words, ~{round(words/550)} pages ({stamp})")
    if todo:
        print("\noutstanding:")
        for t in todo:
            print(f"  - {t}")


if __name__ == "__main__":
    main()
