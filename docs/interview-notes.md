# Interview Notes

A speaking guide for walking someone through BreachAtlas. Every answer here maps to something
real in the repo — point at the file or the ADR when you can. Be honest about trade-offs; the
honesty is what lands.

## The 60-second pitch

> "BreachAtlas is a public, searchable database of publicly reported data breaches. The twist is
> that every breach is mapped to *how* it happened using MITRE ATT&CK, and to *which CIS control*
> would have stopped it. Other sites tell you what leaked; this one tells you why, and what to do
> about it. I built it as a DevSecOps project end to end — hardened FastAPI backend, an SSRF-
> isolated ingestion pipeline, a Next.js frontend, Terraform infrastructure, and a full security
> CI/CD pipeline with SAST, SCA, DAST, IaC scanning, SBOMs, and signed images. It never stores
> leaked data — only metadata — which is a deliberate design and legal choice."

## Architecture

**Q: Walk me through the architecture.**
Four services. A **FastAPI** backend serves a read-only public API over PostgreSQL. A **Next.js**
frontend renders the interactive breach map. A **worker** runs ingestion connectors on a schedule.
A separate **fetcher** is the only thing that touches untrusted URLs, and it's network-isolated
from the database. The frontend reads the API; the API only ever does SELECTs for the public; all
writes go through an authenticated admin area and a review workflow.

**Q: Why split the fetcher into its own service?**
SSRF containment. Ingestion dereferences arbitrary public URLs, which is the classic SSRF vector.
By putting that in its own service with *no network route to the database*, an SSRF can reach the
internet but never the data — the network makes it impossible, independent of the app-level guard.
In compose it's a separate network; in AWS it's security groups (the fetcher SG has no DB rule).
That's defense in depth: the SSRF validator *and* the network both have to fail.

**Q: Why server-side sessions instead of JWTs for admin auth?**
I wanted instant revocation and no client-side token handling. A hashed session token in an
httpOnly cookie means I can kill a session server-side immediately; a stateless JWT can't be
revoked before expiry without extra machinery. For a small admin area, sessions are simpler and
safer. (ADR-0009.)

## Security (the core)

**Q: How do you prevent SQL injection / XSS?**
SQLAlchemy ORM with parameterised queries only — no string-built SQL anywhere. Pydantic validates
and types every input at the edge. The API returns JSON; the frontend never renders raw HTML from
data. And a strict CSP (`default-src 'none'`) plus nosniff / frame-deny headers on every response.
The DAST scan (OWASP ZAP) confirmed it — 0 failures across the injection checks.

**Q: What's your supply-chain security story?**
Pinned dependencies with Dependabot keeping them current; pip-audit / npm audit / Trivy fail the
build on HIGH/CRITICAL CVEs; Semgrep for SAST; gitleaks + GitHub push protection for secrets; SBOMs
with Syft; and Cosign *keyless* image signing on deploy — signatures go to the public Rekor log
using the workflow's OIDC identity, so there's no key to leak. Least-privilege CI with pinned
action versions throughout.

**Q: How do you *know* the pipeline works?**
I built a `vulnerable-demo` branch that plants real issues — command injection, a public S3 bucket,
a CVE-ridden dependency — and opened a PR. CI blocked it with five independent gates. Honestly, one
thing slipped: a fake hardcoded token got past gitleaks, because secret scanners match credential-
*shaped* strings, not arbitrary placeholders. I kept that in the write-up rather than hiding it —
it shows I understand each tool's blind spots, and why you layer them. (`docs/vulnerable-demo.md`.)

**Q: Talk me through the provenance / "we never guess" rule.**
Every field is labelled by confidence — Confirmed, Reported, Analysis, or Undisclosed — and root
cause defaults to **Undisclosed** unless an official or post-incident source states it. Ingestion
files candidates as `in_review`; a human confirms before anything publishes. For a site making
claims about real companies, being wrong is the real risk, so the data model enforces humility.

## DevOps / CI-CD

**Q: Why both GitHub Actions and a Jenkinsfile?**
The Actions pipeline is the real one. The `Jenkinsfile` mirrors the same gates for a Jenkins shop —
each tool in its pinned container via `docker run`, so the only agent requirement is Docker. It
shows the pipeline isn't locked to one CI system. (ADR-0016.)

**Q: Your Terraform — did you deploy it?**
No, and that's deliberate — it's infrastructure-as-code as a portfolio artifact. It costs nothing
until `terraform apply`, and everything that proves it's correct (`validate`, Checkov: 0 failed)
runs free with no AWS account. It's ECS Fargate + RDS + ALB with the SSRF network isolation
enforced by security groups, cost-optimised and fully destroyable. Deploy is a manual, OIDC-gated
workflow — standing up billable infra is always a deliberate human action.

## Trade-offs & "why not X"

- **Why not Kubernetes?** ECS Fargate — no cluster to manage, right-sized for four services. Boring
  on purpose.
- **Why single-AZ RDS / deletion protection off?** A documented cost trade-off for a portfolio
  stack; production flips both on (ADR-0013). I called it out rather than pretending it's prod-grade.
- **Why SQLite in tests?** Fast, hermetic tests with no Docker; production is PostgreSQL. The
  migrations are tested on SQLite and the app is engine-agnostic through the ORM.
- **Why report-only DAST?** A fresh DAST surfaces noise; I baseline first, then promote specific
  rules to gating once triaged — a realistic rollout, not a day-one hard gate.

## Real debugging stories (these land well)

- **pip-audit caught 7 real CVEs in Starlette** via FastAPI during Phase 5. I upgraded the whole web
  stack rather than suppressing them, and all tests stayed green. The pipeline paid for itself on
  day one.
- **A CORS origin mismatch** made the frontend hang forever on `127.0.0.1` while working on
  `localhost` — because browsers treat them as different origins and the backend only allowed one.
  Found it by reading the network tab: the requests were *succeeding* but blocked by CORS.
- **Checkov looked clean locally but failed in CI** — my local Python 3.14 build ran a smaller
  policy set than CI's 3.12. Lesson: run security tools in the same environment as CI. I pinned a
  matching interpreter so it never surprises me again.

## What I'd do next

- Promote DAST to a hard gate once the baseline is triaged.
- Add a WAF and multi-AZ for a real production deployment.
- Wire real historical data into the ingestion connectors beyond the recorded fixtures.
- Add OpenTelemetry tracing across the services for production observability.
