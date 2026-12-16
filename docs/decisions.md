# Decision log (ADR-style)

Each entry records a choice, why it was made, and the trade-offs. Newest decisions
are appended. Source terms-of-use notes for ingestion connectors are recorded here
before each connector is built (Phase 4).

---

## ADR-0001 — Legal & ethical constraints (non-negotiable)

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

These are hard rules enforced throughout the codebase and data model:

1. **No leaked data, ever.** BreachAtlas stores only *metadata* derived from public
   reporting (who, when, what categories, how, which controls). It never stores,
   hosts, mirrors, links to, or helps anyone locate the leaked data itself.
2. **Original writing only.** All summaries and analysis are written in our own words
   and always cite + link their sources. No copied article/filing text beyond the
   minimum needed for internal review.
3. **Facts vs. analysis are labelled.** Every surfaced field carries a provenance
   confidence label — `Confirmed` (official source), `Reported` (credible news),
   `Analysis` (our assessment), or `Undisclosed`. This is enforced by the
   `provenance` table, not left to prose.
4. **Root cause defaults to "Undisclosed."** `breaches.root_cause_status` defaults to
   `undisclosed` and only becomes `disclosed` when an official or post-incident source
   states the cause. We never guess a root cause.

---

## ADR-0002 — Monorepo, per-service containers

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

One repository, one container per service (`backend`, `worker`, `fetcher`, `frontend`),
orchestrated locally with docker compose.

- **Why:** Clear security boundaries (the SSRF-prone fetcher is isolated in its own
  container in Phase 4), one CI pipeline, easy to reason about in interviews.
- **Trade-off:** A monorepo needs path-scoped CI jobs to stay fast; acceptable at this
  size. A polyrepo would isolate blast radius more but adds coordination overhead we
  don't need yet.

---

## ADR-0003 — Backend stack: FastAPI + SQLAlchemy 2.0 + PostgreSQL

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

- **FastAPI** — typed, async, auto-generates OpenAPI docs; strong input validation via
  Pydantic v2 (defends against malformed input).
- **SQLAlchemy 2.0 ORM** — parameterized queries by default (no string-built SQL →
  SQL-injection resistant), portable across Postgres (prod) and SQLite (fast tests).
- **PostgreSQL 16** — relational integrity matters here (many-to-many breach↔technique↔
  control graphs, per-field provenance, changelog).
- **Trade-off:** An ORM adds a learning surface and some query opacity vs. raw SQL, but
  the injection-safety and migration story are worth it for a security-focused project.

---

## ADR-0004 — Alembic for schema migrations (addition to original brief)

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

Alembic was not in the original tech-stack list; added deliberately.

- **Why:** The project's credibility rests on *auditable, accurate data* (feature #10 is
  a per-breach changelog). Versioned, reviewable schema migrations are the database-level
  equivalent of that promise, and are the standard companion to SQLAlchemy.
- **Trade-off:** One more tool to learn, but it replaces fragile hand-written DDL and
  makes schema evolution part of the reviewed git history.

---

## ADR-0005 — Licensing: Apache-2.0 (code) + CC BY-SA 4.0 (data)

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

- **Code → Apache-2.0.** Includes an explicit patent grant (valued by security/enterprise
  reviewers) and is permissive enough for a portfolio project. MIT was the simpler
  alternative; Apache-2.0 chosen for the patent clause and professional signal.
- **Curated data & written summaries → CC BY-SA 4.0.** Software licenses fit code, not
  factual compilations and prose. CC BY-SA requires attribution and share-alike, which
  fits an open, community-correctable breach dataset.
- Note: this split only governs *our* original metadata and writing — never any source's
  copyrighted text, which we do not redistribute (see ADR-0001).

---

## ADR-0006 — Per-field provenance model

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 1

Provenance is stored at the **field** level (`provenance(entity, entity_id, field_name,
confidence_label, source_id, date_retrieved)`), not just once per breach.

- **Why:** A single breach record routinely mixes a `Confirmed` disclosure date (from an
  SEC filing) with an `Analysis` root-cause assessment (ours) and `Reported` record counts
  (news). Field-level labels are the only honest way to show that mix, and directly support
  ADR-0001 rules 3 and 4.
- **Trade-off:** More rows and more work on write; worth it — it *is* the product's
  differentiator.

---

## ADR-0007 — Reference datasets: pinned sources, committed derived subset

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 2

BreachAtlas loads three reference datasets and keeps them updatable:

- **MITRE ATT&CK Enterprise** — official STIX from `mitre-attack/attack-stix-data`, pinned to
  version **20.1** at commit `a8db2f52…` and verified by SHA-256. The raw bundle is ~55 MB, so
  it is **git-ignored**; a `scripts/build_reference.py` step extracts the ~243 KB subset we use
  (techniques, mitigations, and `mitigates` mappings) into `enterprise-attack-derived.json`,
  which **is** committed. `make ref-data` re-downloads and rebuilds it.
- **CISA KEV** — `known_exploited_vulnerabilities.json` from cisa.gov (~1.9 MB, U.S. public
  domain); small enough to commit directly.
- **CIS Controls v8** — see ADR-0008.

- **Why:** Pinning + checksums give supply-chain reproducibility; committing only the derived
  subset keeps the repo light while still working offline and in CI with no network. The raw
  55 MB blob in git history would bloat every clone forever.
- **Trade-off:** `make ref-data` needs network to refresh, and the derived subset must be
  rebuilt when bumping the ATT&CK version. Acceptable for a reference dataset.

---

## ADR-0008 — CIS Controls v8: curated IDs + titles only

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 2

`data/reference/cis/cis_controls_v8.json` contains all **18 controls and 153 safeguard
numbers + short titles**, with attribution — but **not** the full normative guidance text,
which is under a CIS license and not redistributed.

- **Why:** We only need safeguard identifiers/titles to map our prevention controls to CIS v8.
  Control/safeguard numbers and short titles are factual identifiers; the licensed prose stays
  at CIS.
- **Caveat:** Safeguard titles were transcribed for development and are flagged
  `"verified": false` in the file. They must be checked against the official CIS Controls v8
  before publication (Phase 12).
- **Mapping crosswalk:** `data/reference/crosswalk/mitigation_to_control.json` maps ATT&CK
  mitigations → our controls. It is our own **Analysis**, used only to *suggest* controls to a
  human reviewer — never to auto-publish.

---

## ADR-0009 — Admin auth, roles, review workflow, and audit log

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 3

- **Sessions, not JWTs.** Login creates an opaque high-entropy token; only its **SHA-256 is
  stored** (`sessions.token_hash`), sent to the client as an httpOnly, SameSite=Lax cookie
  (Secure in production). This is instantly revocable (logout, disable user, expiry) and a DB
  leak cannot be replayed. JWTs were rejected for this phase because revocation needs a denylist.
- **Argon2** (`argon2-cffi`) for password hashing — memory-hard, modern default.
- **TOTP MFA** (`pyotp`): per-user enroll → verify → enforced at login. Login errors are
  **generic** ("Invalid credentials") so MFA failure doesn't reveal a correct password.
- **Roles:** `editor` (draft + submit), `reviewer` (approve/publish/reject), `admin` (+ user
  management + audit log). Enforced by a `require_role()` dependency; `admin` is always allowed.
- **Review state machine** (`app/services/review.py`): `draft → in_review → approved →
  published` (+ `changes_requested`, `rejected`). **Nothing auto-publishes** — `is_published`
  flips true only on an explicit `publish` from an `approved` record. Every transition writes a
  per-breach changelog entry *and* an audit entry.
- **Audit log** (`audit_log`) is distinct from the per-breach changelog: it records *who did
  what* across the whole admin surface (logins, user creation, transitions), with actor email
  denormalized so history survives user deletion.
- **First admin** is created via `python -m app.cli.create_user`; the password comes from an env
  var or a hidden prompt, never argv or the repo.

**Known limitations (documented for interviews / production hardening):**
- `users.mfa_secret` is stored unencrypted. Production should encrypt it at rest (e.g. app-level
  envelope encryption with a KMS key), since a DB read otherwise yields the TOTP seed.
- Login is covered by the global per-IP rate limit; a stricter per-route login throttle and
  account lockout are a future enhancement.
- Session cookie `Secure` is disabled outside production so local http dev works.

---

## ADR-0010 — Isolated SSRF-hardened fetcher + ingestion worker

**Date:** 2026-11-26 · **Status:** Accepted · **Phase:** 4

- **The fetcher is a separate service/container** (`services/fetcher`) and the *only* thing that
  dereferences external URLs. In docker compose it sits on its own `fetchnet` network with **no
  route to the database**; the worker bridges `internal` + `fetchnet`. So even a total fetcher
  compromise cannot reach Postgres or internal services.
- **SSRF guard** (`app/ssrf.py`, heavily tested): http/https only; rejects any host whose literal
  IP — or **every** resolved DNS address — is private, loopback, link-local (incl. the
  `169.254.169.254` metadata endpoint), CGNAT, reserved, multicast or unspecified; **re-validates
  every redirect hop**; caps redirects, response size, and time.
- **Worker** (`app/ingestion`, run as a separate container from the same backend image) uses
  **APScheduler** to run connectors on their own cadence. It calls the fetcher over HTTP and never
  fetches directly.
- **Pluggable extractor** (`Extractor` Protocol, rule-based today) so an AI extractor can slot in
  later without touching the pipeline. Candidates are deduplicated (same org + close dates) and
  created as **`in_review`** with full provenance, a changelog entry, and an audit entry — nothing
  is published automatically (ties into ADR-0009).

**Known limitation:** the guard resolves-then-fetches, leaving a narrow TOCTOU / DNS-rebinding
window where a second resolution could differ. Mitigated by rejecting if *any* resolved address is
internal; production hardening would pin the connection to the validated IP and/or route the
fetcher through an egress allowlist proxy.

---

## ADR-0011 — News RSS is leads-only; provenance by source type; safe XML

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 4

- **News is never a confirmed fact.** The RSS connector produces **leads**: `confirmation_status
  = unconfirmed`, `source_type = news`, and the organization is a *heuristic* parse of the
  headline. A reviewer confirms the org and adds authoritative sources before publishing. Root
  cause is never taken from news (stays Undisclosed), honoring "never the sole source for root
  cause."
- **Provenance now depends on the source.** Official / regulator / filing sources label
  `organization` and `date_disclosed` **Confirmed**; news labels them **Analysis** / **Reported**.
  So the per-field trust labels reflect where each value actually came from.
- **Untrusted XML is parsed with `defusedxml`**, not stdlib ElementTree, to block XXE and
  entity-expansion (billion-laughs) attacks from hostile feeds. A test asserts the rejection.
- **Feeds are configured per deployment** (`NEWS_RSS_FEEDS`, empty by default) so each feed's ToU
  is checked before it is enabled.

This completes Phase 4's ingestion connectors: SEC EDGAR, HHS OCR, Maine AG, UK ICO, News RSS —
all behind the isolated SSRF fetcher, all filing candidates into the review queue.

---

## ADR-0012 — CI/CD security scanning pipeline (no cloud)

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 5

A single `.github/workflows/ci.yml` runs the security gates on every push/PR; `docs/security-scanning.md`
has the full stage table and false-positive policy.

- **Least privilege:** top-level `permissions: {}`; each job grants only `contents: read` and, where
  it uploads SARIF, `security-events: write`. Actions are **pinned to specific versions**.
- **Gates fail on HIGH/CRITICAL:** gitleaks (secrets), Semgrep (SAST), pip-audit + Trivy fs (SCA),
  Hadolint (Dockerfiles), Trivy image (containers); Syft produces SBOM artifacts; tests (incl. the
  SSRF + admin-authz tests) must pass. Results go to GitHub code scanning as SARIF.
- **Pre-commit** (`.pre-commit-config.yaml`) runs gitleaks, ruff, Hadolint and hygiene hooks locally.
- **Deferred by design:** the Checkov (Terraform) and npm audit (frontend) jobs are **added in
  Phases 7 and 6** when those files exist (`hashFiles` is not valid in a job-level `if`, so they
  are not stubbed in now); Cosign signing (Phase 9) and ZAP DAST (Phase 8) come later.
- **Semgrep runs in its official container** (its pip install breaks on setuptools ≥81, which dropped
  `pkg_resources`).

**The pipeline proved itself immediately:** pip-audit caught 7 real CVEs in `starlette` 0.41.3 (via
FastAPI). We **upgraded** the web stack (FastAPI 0.165, Starlette 1.10, Uvicorn 0.54, Pydantic 2.14,
pytest 9.0.3) rather than suppressing; all tests stayed green and the SCA scans are now clean.

---

## ADR-0013 — AWS infrastructure as Terraform (ECS Fargate + RDS), never auto-applied

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 7

`infra/terraform/` describes the full production-shaped stack as code. It is a **portfolio
artifact**: nothing is applied automatically and no state is committed, so it costs **$0** until
someone deliberately runs `terraform apply`. Everything that proves it is correct — `fmt`,
`validate`, and the Checkov scan — runs locally and in CI for free, with no AWS account.

- **Shape:** VPC across 2 AZs (public subnets for the ALB + a single cost-saving NAT; private
  subnets for everything with data). ECS **Fargate** runs the four services (backend, worker,
  fetcher, frontend) on **Fargate Spot**; **RDS PostgreSQL 16** (db.t4g.micro) holds the data;
  **ALB** does path routing (`/api/*` → backend, else frontend); **ECR** stores images; **Secrets
  Manager** holds the DB password; one **customer-managed KMS key** (with rotation) encrypts RDS,
  secrets, logs, and ECR.
- **The network split is cloud-enforced.** The docker-compose property — the SSRF fetcher can
  reach the internet but **never the database** — is reproduced with security groups: the fetcher
  SG has **no egress rule to the RDS SG**, and the RDS SG admits 5432 **only** from the backend and
  worker SGs. An SSRF in the fetcher cannot open a DB connection regardless of any app-level guard.
  VPC flow logs make any attempt auditable.
- **Secrets never touch code or env.** The DB password is generated by Terraform, stored in Secrets
  Manager, and injected into containers via ECS `secrets` (from KMS) — never a plaintext task-def
  env var, never in tfvars, never in git. `*.tfvars` and all state are git-ignored.
- **Least-privilege IAM:** a separate task-execution role (ECR pull, logs, read *only this stack's*
  secret, decrypt with *only this stack's* key) and empty per-service task roles, ready to grant
  scoped runtime perms without widening the execution role.
- **Checkov gate (Phase-7 CI activation):** the `iac-scan` job runs Checkov on the Terraform and
  uploads SARIF. The config is **310 passed / 0 failed / 16 skipped**; every skip is an inline
  `checkov:skip` with a stated reason (single-AZ, deletion-protection-off and no final snapshot so
  the portfolio stack stays destroyable; Performance Insights off for cost; ALB:80 open only to
  redirect to HTTPS; the KMS root-admin statement that prevents key lockout; and the ALB-logs
  bucket using SSE-S3 because ALB log delivery cannot write to a CMK-encrypted bucket).
- **Portfolio-vs-production deltas are explicit** in each file: a real deployment flips Multi-AZ,
  deletion protection, final snapshots, and one-NAT-per-AZ on, and configures the commented S3
  remote state backend. HTTPS turns on by supplying `certificate_arn`; without it the config still
  validates and plans in "artifact mode."

---

## ADR-0014 — DAST with OWASP ZAP + a manual, OIDC-gated deploy pipeline

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 8

Phase 8 adds the two runtime pieces: a dynamic security scan of the live app, and the delivery
path that would put it in AWS. Neither costs anything in normal operation.

- **DAST (`.github/workflows/dast.yml`):** stands the API up for real (SQLite + migrations + demo
  seed + uvicorn) and runs **OWASP ZAP** `zap-api-scan` against the live `/openapi.json`, so every
  endpoint is exercised. It lives in its **own workflow** (push to `main`, weekly, on demand) — not
  the PR gate — because a live scan takes minutes. Report-only to start (`-I || true`): it produces
  an HTML/JSON/Markdown artifact and a job summary, with a documented path to promote it to a hard
  gate once triaged. Noise is tuned narrowly in `.zap/rules.tsv` (3 IGNOREs, each with a reason).
  See `docs/dast.md`.
- **The app already passes the obvious checks.** The backend sets secure headers on every response
  (nosniff, frame-deny, strict CSP, Referrer-Policy, COOP, Permissions-Policy), the public API is
  read-only + rate-limited, and admin routes require auth — so ZAP mostly confirms the posture.
- **Deploy (`.github/workflows/deploy.yml`):** a **manual-only** CD template. It authenticates with
  **GitHub OIDC** (`AWS_DEPLOY_ROLE_ARN`) — no long-lived AWS keys in GitHub — builds/pushes the
  three images to ECR, runs `terraform plan` by default, and `terraform apply` **only** when
  dispatched with `confirm = DEPLOY`. It never runs automatically and does nothing until the role
  secret + remote state are configured, so standing up billable AWS is always a deliberate human
  action.
- **Frontend is now containerised** (`services/frontend/Dockerfile`, Next.js standalone output,
  non-root) so all three services are deployable, matching the ECS task definitions from ADR-0013.

---

## ADR-0015 — Supply-chain hardening: npm audit, Dependabot, Cosign keyless, repo settings

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 9

Phase 9 hardens what goes into the artifacts and proves who built them.

- **`npm audit` gate** added to `ci.yml` (`sca-npm-audit`) — frontend deps fail the build on
  HIGH/CRITICAL. Baseline at introduction: **0 vulnerabilities**. This is the job deferred from the
  earlier CI note now that `services/frontend` exists.
- **Dependabot** (`.github/dependabot.yml`) opens grouped weekly PRs for Python (backend + fetcher),
  npm (frontend), GitHub Actions, and all three Dockerfiles — so upgrades stay small and reviewable.
- **Cosign keyless image signing** wired into the **manual** `deploy.yml`: each image is signed **by
  digest** using the workflow's **GitHub OIDC** identity (no private keys), and verified immediately,
  pinned to this repo's deploy workflow + GitHub's OIDC issuer. Signatures publish to the **public
  Sigstore/Rekor transparency log**, so signing runs **only on a real deploy** (`confirm = DEPLOY`),
  never on ordinary CI. Chosen over documentation-only so the artifact is a working signed-supply-chain
  pipeline. See `docs/supply-chain.md`.
- **Repo hardening** (applied via `gh` on `raktimkakati01/breachatlas`): secret scanning + push
  protection, Dependabot alerts, and private vulnerability reporting (`SECURITY.md`) + `CODEOWNERS`.
  Branch protection on `main` was initially left off so direct pushes stayed convenient on a solo
  repo — a deliberate convenience-vs-rigor call. **Superseded by ADR-0018**, which turns it on
  while keeping direct pushes working.

---

## ADR-0016 — The pipeline, mirrored in a Jenkinsfile

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 10

A declarative `Jenkinsfile` at the repo root expresses the **same security gates** as
`.github/workflows/ci.yml`, so the pipeline is portable to a Jenkins shop (a common enterprise
requirement) — not locked to GitHub Actions.

- **Same gates, same order:** tests + ruff, gitleaks, Semgrep, pip-audit, npm audit, Trivy (fs +
  image), Hadolint, Checkov, Syft SBOMs — then a manual, gated deploy that mirrors `deploy.yml`.
  A header comment maps each stage to its GitHub Actions job.
- **Tools run in pinned containers** via `docker run`, so the only agent requirement is a Docker
  daemon — nothing is installed on the controller/agent, and the tool versions stay in lockstep
  with the Actions pipeline.
- **Security gates run in `parallel`**; the deploy stage is guarded by `when { branch 'main' &&
  params.DEPLOY }` plus an `input` approval and a Jenkins credential (`aws-deploy-role`), so
  standing up billable AWS is a deliberate, human-approved action — the same posture as the
  Actions deploy.
- **Portfolio artifact:** it is validated for structure here; a full declarative-linter check
  needs a running Jenkins. It demonstrates the pipeline-authoring skill without requiring a
  Jenkins server to exist.

---

## ADR-0017 — A vulnerable-demo branch to prove the gates actually block

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 11

The whole security pipeline is only credible if it *stops* bad code, so the
`vulnerable-demo` branch plants known-bad code/config/deps and opens a **DO NOT
MERGE** PR ([#13](https://github.com/raktimkakati01/breachatlas/pull/13)) to
`main`. CI fails; `main` never contains any of it. Full write-up in
`docs/vulnerable-demo.md`.

- **Planted & blocked:** Semgrep (command/SQL injection, MD5, `eval`), Checkov
  (public S3 + `0.0.0.0/0` SG), and pip-audit + Trivy fs + Trivy image (an old
  `requests` with CVEs). **Five independent gates** block the merge.
- **Honest finding, kept in the record:** the planted *hardcoded placeholder*
  token slipped past gitleaks and Semgrep, because secret scanners match
  credential-*shaped* strings (entropy / provider formats), not arbitrary
  assignments. A real secret would be caught — and push protection (Phase 9)
  would block the push before CI ran. The lesson — defense in depth, and know
  each tool's blind spots — is more valuable than a staged "everything's red,"
  so the demo is documented as-is rather than tuned to catch everything.
- **Isolation:** the vulnerable code lives only on the branch; the PR stays open
  as the artifact and is never merged.

---

## ADR-0018 — Branch protection on `main`, and triaging the Checkov alert backlog

**Date:** 2026-12-16 · **Status:** Accepted · **Phase:** 12

Two loose ends from the GitHub repo surface, closed together.

**Branch protection is now on** (repository ruleset "Protect main", reversing the
convenience call in ADR-0015). The ruleset blocks **force-pushes** and **deletion** of the
default branch and requires the **13 `ci.yml` status checks** to pass: tests + ruff,
gitleaks, Semgrep, Checkov, Trivy fs, npm audit, pip-audit, Hadolint x2, Trivy image x2, and
Syft SBOM x2.

- **Repository admins keep an `always` bypass**, so solo direct pushes to `main` still work.
  Required status checks otherwise block direct pushes too, which would force a pull request
  for every one-line change. The rules still apply to the PR path and to anyone else.
- **DAST is deliberately *not* a required check.** `dast.yml` triggers on push to `main`, a
  weekly cron, and manual dispatch — never on `pull_request`. Requiring it would leave every
  PR waiting on a check that is never going to report.
- **No required reviews**, for the same solo-repo reason. A second pair of eyes is the one
  control a single maintainer cannot give themselves; worth adding the moment anyone else
  commits.

**The 16 Checkov code-scanning alerts are dismissed as accepted risk, not fixed.** Every one
of them is an inline `checkov:skip` that Checkov itself already reports as passing — the CI
job is **310 passed / 0 failed / 16 skipped**, and the gate has never been red on `main`.

- **Why they showed as open alerts at all:** Checkov's SARIF *does* mark each skipped result
  with a proper SARIF 2.1.0 `suppressions` entry (`kind: inSource`) carrying the author's
  justification. GitHub code scanning ignores that property on third-party SARIF uploads and
  raises each one as an open alert anyway. So the Security tab read "16" while the scanner
  read "0 failed" — a tool-integration gap, not a finding.
- **The fix is dismissal with a reason**, applied via the code-scanning API: each alert is
  closed as *won't fix* with its inline justification as the dismissal comment, so the
  rationale lives in the alert as well as in the Terraform. Dismissals persist across
  re-uploads, and a genuinely new Checkov finding will still raise a fresh open alert.
- **Nothing was suppressed to make a number go green.** The 16 fall into three groups:
  *platform constraints* (ALB log delivery cannot write to a CMK-encrypted bucket; a KMS key
  policy must scope to `"*"` = the key itself; access logging on the access-log bucket would
  recurse), *architecture* (ALB→task traffic is HTTP inside the private VPC because TLS
  terminates at the ALB; port 80 is open only to serve an HTTPS redirect), and *deliberate
  portfolio-vs-production deltas* (single-AZ, deletion protection off, no Performance
  Insights, no WAF, no cross-region replication, no Secrets Manager rotation Lambda) that
  ADR-0013 already lists as the flags a real deployment flips.

---

## ADR-0018 — Phase 12: portfolio docs + pre-public review

**Date:** 2026-11-27 · **Status:** Accepted · **Phase:** 12

The final phase makes the project legible to a reader (and defensible in an interview) and
confirms it is safe to be public.

- **README** rewritten from a Phase-1 stub into a full portfolio front page: architecture diagram,
  a "security at a glance" table, run instructions, and a section per phase (1–11) with links.
- **Threat model** (`docs/threat-model.md`) — assets, trust boundaries, STRIDE-by-component
  threats + mitigations (pointing at the code/config), and the explicitly accepted risks. The
  recurring principle: defense in depth; no single control trusted alone.
- **Interview notes** (`docs/interview-notes.md`) — the 60-second pitch, Q&A for architecture /
  security / DevOps / trade-offs, and the real debugging stories (the Starlette CVEs, the
  localhost-vs-127.0.0.1 CORS hang, the Checkov Python-version mismatch).
- **Pre-public secret/PII sweep** — confirmed no work email anywhere in the tree or git history,
  no hardcoded secrets, and no personal name / phone / personal email beyond the public GitHub
  handle. Only two committers: the owner and `dependabot[bot]`; no AI attribution on any commit.
- The deliberately vulnerable code stays isolated on the `vulnerable-demo` branch; `main` is clean.

---

## Source terms-of-use / licensing notes

**Reference datasets (Phase 2):**
- **MITRE ATT&CK** — free under the ATT&CK Terms of Use (attribution required): https://attack.mitre.org/resources/legal-and-branding/terms-of-use/ . Checked 2026-11-26.
- **CISA KEV** — U.S. Government work, public domain; CISA requests attribution. Checked 2026-11-26.
- **CIS Controls v8** — © Center for Internet Security. We store only numbers + short titles for mapping/attribution; full text obtained separately from CIS. Checked 2026-11-26.

**Ingestion connectors (filled in per connector during Phase 4):**

> Before implementing each ingestion connector we check the source's current Terms of Use
> and `robots.txt`, record the findings here with the date checked, and skip any source
> whose terms forbid this use.

- **SEC EDGAR** — _checked 2026-11-26._ Public-domain U.S. Government data. Fair Access requires a
  **descriptive User-Agent with a contact** (requests without one get HTTP 403 "Request Rate
  Threshold Exceeded") and **≤ 10 requests/second**; see sec.gov/developer. We enforce the UA in
  the fetcher (`FETCHER_USER_AGENT`) and build/test against recorded fixtures; live pulls are
  opt-in (`make ingest-edgar`). Permitted for this use.
- **HHS OCR breach portal** — _checked 2026-11-26._ Public-domain U.S. Government data (breaches
  affecting 500+ individuals). No `robots.txt` (404 → no crawl restrictions). The portal exposes
  the list as a CSV export; the connector parses CSV and is built/tested against fixtures. Note:
  the live CSV export is JSF-driven, so a live run needs the portal's export request wired up
  (follow-up). Permitted for this use.
- **Maine AG breach notifications** — _checked 2026-11-27._ Public consumer-protection records
  published by the Maine Attorney General as a searchable list with CSV export. `robots.txt`
  returned **403** to a basic client (the site blocks non-browser clients; not an explicit crawl
  rule), so live access should use appropriate headers + rate limits via the fetcher. Built/tested
  against fixtures; column headers vary over time so the extractor matches several aliases.
  Permitted for this use.
- **UK ICO enforcement** — _checked 2026-11-27._ `robots.txt` **allows**
  `/action-weve-taken/enforcement/` (only `/private`, `/restricted` are disallowed) with a
  **6s crawl-delay** — our daily schedule is well within it. Enforcement actions are HTML, parsed
  with `beautifulsoup4` (html.parser); CSS selectors may need tuning if the ICO markup changes.
  ICO content is Crown copyright, generally reusable under the Open Government Licence; we store
  only metadata + our own summaries regardless. Not every enforcement action is a data breach, so
  entries are leads for human review. Permitted for this use.
- **News RSS (leads only)** — _checked 2026-11-27._ RSS/Atom is syndication content; each feed's
  own ToU must be reviewed before it is added to `NEWS_RSS_FEEDS` (empty by default). Used only to
  create unconfirmed leads, never as the sole source for root cause. XML parsed with `defusedxml`.
