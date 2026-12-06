# References

Use a consistent style (APA or IEEE — pick one and apply it throughout). The
brief requires the textbook to be cited for architecture patterns, plus any
additional sources used.

## Required

Erl, T., & Barceló Monroy, E. (2023). *Cloud Computing: Concepts, Technology,
Security & Architecture* (2nd ed.). Pearson. — Chapters 13–15.

> **Check the publication year and publisher against your own copy** before
> submitting; do not copy the line above on trust.

## In-text citation pattern

Follow the brief's own example:

> The proposed architecture uses a load-balancing pattern discussed in the
> textbook [insert relevant section]. For this project, we assume the
> application must support 1,000 concurrent users.

## Additional sources

Add anything else you actually used. Likely candidates, each cited only if you
read it:

- Official documentation for the images used in the prototype (Docker,
  PostgreSQL, Nginx, Redis, Node.js) — for the configuration claims in the
  README and the security analysis.
- A cloud provider's well-architected or reliability guidance, if you drew on it
  for the availability and failure reasoning.
- Any source consulted for the RPO/RTO or availability figures. If a figure is
  ours rather than sourced, it belongs in `05-assumptions.md` and must be
  labelled an assumption, not cited.

## Software and tooling note

State in the report that the prototype was built with Docker and Docker Compose
and lists its exact image versions in the Dockerfiles, so the build is
reproducible. Follow your course's policy on declaring AI assistance.
