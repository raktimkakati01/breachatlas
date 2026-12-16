# BreachAtlas

> **A searchable, visual database of publicly reported data breaches — mapped to _how_ they happened and _which security controls_ would have prevented them.**
>
> Other sites show *what leaked*. BreachAtlas shows *why it happened* and *what would have stopped it*.

A full-stack **DevSecOps portfolio project**, built end to end: a hardened FastAPI backend, an
SSRF-isolated ingestion pipeline, a Next.js frontend, Terraform infrastructure, and a security
CI/CD pipeline with SAST, SCA, DAST, IaC scanning, SBOMs, and signed images.

## Architecture

```
  Anonymous users                               Operators (authenticated)
        │                                                 │
   ┌────▼─────┐      read-only      ┌──────────┐    ┌─────▼──────┐
   │ Frontend │────────────────────▶│  Public  │    │   Admin    │  sessions · roles · MFA
   │ Next.js  │                     │   API    │    │  /admin    │  review workflow
   └──────────┘                     │ FastAPI  │    └─────┬──────┘
                                    └────┬─────┘          │ writes (behind review)
                                         │  SELECT        │
                                    ┌────▼────────────────▼────┐
                                    │        PostgreSQL        │
                                    └────▲─────────────────────┘
                                         │ write
                               ┌─────────┴─────────┐
                               │  Worker (ingest)  │──┐ schedule
                               └─────────┬─────────┘  │
                                         │ 8001       │  ATT&CK · CIS v8 · CISA KEV
                               ┌─────────▼─────────┐  │
                               │ Fetcher (SSRF-    │  │  ✗ NO route to the database
                               │ hardened, isolated)│─┼────────────▶ untrusted public URLs
                               └───────────────────┘  │
     ─────────────────────────────────────────────────────────────────────────────
     CI/CD gates: gitleaks · Semgrep · pip-audit · npm audit · Trivy (fs+image) ·
     Hadolint · Checkov · OWASP ZAP (DAST) · Syft (SBOM) · Cosign (signing)
     Infra (IaC): VPC · ECS Fargate · RDS · ALB · ECR · KMS · least-privilege IAM
```

## Security at a glance

| Layer | What's in place |
|---|---|
| **App** | ORM-only queries, Pydantic validation, strict CSP + security headers, per-IP rate limiting, read-only public API |
| **AuthN/Z** | Argon2id, server-side sessions (httpOnly), TOTP MFA, roles, append-only audit log, review-before-publish |
| **Ingestion** | SSRF-hardened fetcher, network-isolated from the DB, `defusedxml`, size/time caps, "never guess" provenance |
| **CI/CD** | SAST, SCA, secret scanning + push protection, IaC scan, DAST, SBOMs, keyless image signing — fail on HIGH/CRITICAL |
| **Infra** | Private subnets, KMS encryption, security-group isolation, secrets in Secrets Manager, OIDC deploys (no stored keys) |

Deep dives: **[threat model](docs/threat-model.md)** · **[decisions / ADRs](docs/decisions.md)** ·
**[security scanning](docs/security-scanning.md)** · **[DAST](docs/dast.md)** ·
**[supply chain](docs/supply-chain.md)** · **[vulnerable-demo (proof the gates work)](docs/vulnerable-demo.md)** ·
**[interview notes](docs/interview-notes.md)**

---

## ⚖️ Legal & ethical rules (non-negotiable)

- **Never** store, host, link to, or help anyone find leaked data itself — only *metadata* from public reporting.
- Summaries and analysis are **original writing**, never copied text. Always cite and link sources.
- Confirmed facts are clearly labelled vs. our own analysis (see the provenance model).
- Root cause defaults to **"Undisclosed"** unless an official / post-incident source states it. We never guess.

Full rationale and source terms-of-use notes live in [`docs/decisions.md`](docs/decisions.md).

---

## Phase 1 — what exists today

A FastAPI + PostgreSQL backend with the full data model, a **read-only** public API,
a small **clearly-labelled demo fixture dataset**, and a pytest suite. No cloud, no secrets,
no ingestion yet.

### Run locally (Docker)

```bash
cp .env.example .env        # edit POSTGRES_PASSWORD to a local value
make up                     # starts postgres + backend
make migrate                # applies the schema
make seed                   # loads DEMO fixtures (clearly marked demo data)
# API docs:  http://localhost:8000/docs
make down
```

### Run the tests (no Docker needed — uses in-memory SQLite)

Requires **Python 3.11 or 3.12** (3.13+ has no `pydantic-core` wheels yet). The target
creates the backend virtualenv on first run, then reuses it:

```bash
make test
```

Override the interpreter if `python3.12` isn't your default: `make test PYTHON=python3.11`.
Prefer to drive it yourself?

```bash
cd services/backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest -q
```

---

### Reference data (Phase 2)

BreachAtlas loads three reference datasets and maps breaches against them:

- **MITRE ATT&CK Enterprise** v20.1 — 706 techniques + 44 mitigations (committed as a compact
  243 KB derived subset; the raw ~55 MB STIX is git-ignored, rebuildable via `make ref-data`).
- **CIS Controls v8** — all 18 controls / 153 safeguards (IDs + titles; see `docs/decisions.md`).
- **CISA KEV** — the Known Exploited Vulnerabilities catalog.

```bash
make load-ref     # load ATT&CK / CIS / KEV into the database (docker)
make ref-data     # re-download pinned sources + rebuild the committed ATT&CK subset
```

Mapping logic (`app/mapping/`) turns a breach's ATT&CK techniques into **suggested** controls
(technique → ATT&CK mitigation → CIS-aligned control) and validates that every control points at
a real CIS safeguard. Suggestions are advisory only — a human reviewer confirms them (Phase 3).

### Admin area & review workflow (Phase 3)

An authenticated admin area (`/admin`) gates everything behind **server-side sessions**
(httpOnly cookie), **roles**, and optional **TOTP MFA**:

- **Roles**: `editor` (draft + submit), `reviewer` (approve / publish / reject), `admin`
  (+ user management + audit log).
- **Review workflow** — nothing publishes automatically:
  `draft → in_review → approved → published` (plus `changes_requested`, `rejected`). Publishing
  is an explicit reviewer/admin action; every transition is changelogged **and** audit-logged.
- **Audit log** (`/admin/audit`, admin-only) records every admin action (logins, user creation,
  transitions).

Create the first admin (password via env or hidden prompt — never committed):

```bash
BREACHATLAS_ADMIN_PASSWORD='choose-a-strong-one' make create-admin EMAIL=you@example.com
```

See `docs/decisions.md` (ADR-0009) for the auth design and its documented limitations.

### Ingestion: isolated fetcher + SEC EDGAR (Phase 4)

Ingestion is split for safety:

- **Fetcher** (`services/fetcher`, its own container) is the only component that dereferences
  external URLs. It is **SSRF-hardened** — http/https only; blocks private / loopback / link-local
  (incl. `169.254.169.254` metadata) / CGNAT / reserved addresses, resolving DNS and re-checking
  **every redirect hop**; caps redirects, size and time. In compose it runs on a network with **no
  route to the database**.
- **Worker** (`services/worker`, same image as backend, scheduler command) runs connectors on a
  schedule, calls the fetcher, deduplicates, and files candidates into the review queue as
  `in_review`. Nothing publishes automatically.
- **Connectors** (each with its own extractor behind a shared Protocol):
  - **SEC EDGAR** — 8-K filings citing **Item 1.05** (material cyber incidents) via the official
    full-text search API.
  - **HHS OCR** — US healthcare breaches affecting 500+ individuals (CSV breach portal; brings
    `records_affected` and sector).
  - **Maine AG** — Maine Attorney General breach notifications (CSV list; per-entity resident
    counts).
  - **UK ICO** — Information Commissioner's Office enforcement actions (HTML list, parsed with
    BeautifulSoup; first non-US source).
  - **News RSS** — security-news feeds, parsed with `defusedxml` (XXE-safe), producing
    **unconfirmed leads only** for human review (never a confirmed fact or a root-cause source).

All are built/tested against recorded fixtures; a live SEC pass is opt-in:

```bash
# Set a real contact UA first (SEC blocks requests without one):
FETCHER_USER_AGENT='BreachAtlas/0.1 (you@example.com)' make ingest-edgar
```

All five Phase 4 connectors are complete; a live news-RSS feed list is configured per deployment
(`NEWS_RSS_FEEDS`) after each feed's terms are reviewed.

### CI/CD security pipeline (Phase 5)

Every push/PR runs `.github/workflows/ci.yml` — least-privilege jobs, pinned actions, fail on
HIGH/CRITICAL, SARIF to GitHub code scanning:

**gitleaks** (secrets) · **Semgrep** (SAST) · **pip-audit + Trivy fs + npm audit** (SCA) ·
**Hadolint** (Dockerfiles) · **Trivy image** (containers) · **Checkov** (Terraform IaC) · **Syft**
(SBOM) · **pytest** (incl. SSRF + admin-authz tests). A separate workflow runs **OWASP ZAP** (DAST)
against the live API, and the manual deploy signs images with **Cosign** (keyless). Pre-commit hooks
mirror the fast checks locally.

Full stage table + false-positive policy: [`docs/security-scanning.md`](docs/security-scanning.md).

```bash
pipx install pre-commit && pre-commit install   # local hooks
```

### Frontend (Phase 6)

A **Next.js + Tailwind** app (`services/frontend`) that reads the public API and renders an
interactive map: each breach is a line from *how it happened* (ATT&CK techniques, in amber) to
*what would have stopped it* (CIS controls, in verdigris). Breach and control pages, a `⌘K` search
palette, magnitude-scaled nodes, and a responsive mobile layout.

```bash
cd services/frontend && npm install && npm run dev   # http://localhost:3000
```

### Infrastructure as code (Phase 7)

`infra/terraform` describes the full AWS stack — VPC across 2 AZs, ECS Fargate, RDS PostgreSQL,
ALB, ECR, one KMS key, least-privilege IAM — with the SSRF network isolation enforced by security
groups. It's a **$0 artifact**: nothing is applied, no state is committed, and it validates +
passes Checkov (0 failed, documented skips) with no AWS account. See
[`infra/terraform/README.md`](infra/terraform/README.md).

### DAST + deploy (Phase 8)

`.github/workflows/dast.yml` stands the API up and runs **OWASP ZAP** against the live OpenAPI
(0 failures across the active checks). `deploy.yml` is a manual, OIDC-gated delivery pipeline
(build → push → Cosign sign → `terraform apply`) that never runs automatically. See
[`docs/dast.md`](docs/dast.md).

### Supply chain + repo hardening (Phase 9)

Dependabot (Python, npm, Actions, Docker), `npm audit` in CI, **Cosign** keyless signing, and
repo settings (secret scanning + push protection, Dependabot alerts, private vulnerability
reporting). See [`docs/supply-chain.md`](docs/supply-chain.md).

### Portable pipeline (Phase 10)

A declarative [`Jenkinsfile`](Jenkinsfile) mirrors the same security gates for a Jenkins shop —
every tool in its pinned container, so the pipeline isn't locked to GitHub Actions.

### Proof the gates work (Phase 11)

The `vulnerable-demo` branch plants real issues and opens a DO-NOT-MERGE PR; CI blocks it with five
independent gates. The write-up is honest about what *didn't* get caught, too — see
[`docs/vulnerable-demo.md`](docs/vulnerable-demo.md).

## Repository layout

```
services/backend     FastAPI API, SQLAlchemy models, Alembic migrations, tests   (Phase 1)
services/worker      Ingestion scheduler                                          (Phase 4)
services/fetcher     SSRF-isolated URL fetcher                                    (Phase 4)
services/frontend    Next.js + Tailwind UI                                        (Phase 6)
data/reference       MITRE ATT&CK / CIS Controls v8 / CISA KEV                    (Phase 2)
infra/terraform      AWS infrastructure (Terraform)                               (Phase 7)
.github/workflows    ci.yml (gates) · dast.yml (ZAP) · deploy.yml (OIDC CD)       (Phases 5/8)
Jenkinsfile          the same gates, mirrored for Jenkins                         (Phase 10)
docs/                decisions (ADRs), threat model, security scanning, DAST,
                     supply chain, vulnerable-demo, interview notes
```

## License

Code is licensed under **Apache-2.0** (see [`LICENSE`](LICENSE)). The curated breach data
and original written summaries are offered under **CC BY-SA 4.0** — see `docs/decisions.md`.
