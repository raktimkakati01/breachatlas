# BreachAtlas — Threat Model

A pragmatic threat model for a public, read-only breach-intelligence site with an
authenticated editorial backend and an automated ingestion pipeline. It names the
assets worth protecting, the trust boundaries, the threats that matter, and where
each is mitigated — plus the risks knowingly accepted.

## 1. What we are protecting (assets)

| Asset | Why it matters |
|---|---|
| **Integrity of published breach data** | The product's whole value is being *accurate*. A tampered or fabricated entry is the worst outcome. |
| **The editorial backend** (admin accounts, review workflow) | Controls what the public sees. Account takeover = publish-anything. |
| **The database** | Holds the curated data and admin credentials (hashed). |
| **The ingestion pipeline** | Pulls untrusted content from the public internet — a direct path for SSRF / malicious input. |
| **Build & supply chain** (CI, images, IaC) | A compromise here reaches production without touching the app. |
| **Reputation / legal standing** | We publish about real organisations; wrong or defamatory claims, or hosting leaked data, carry real risk. |

**Explicit non-asset:** BreachAtlas **never stores or links to leaked data itself** — only
*metadata* from public reporting. This single design rule removes the most dangerous asset a
breach site could hold.

## 2. Trust boundaries

```
  Internet (anonymous)                    Operators (authenticated)
        │                                          │
   ┌────▼─────┐   read-only    ┌──────────┐   ┌────▼─────┐
   │ Frontend │───────────────▶│  Public  │   │  Admin   │  sessions + roles + MFA
   │ (Next.js)│                │   API    │   │  /admin  │
   └──────────┘                └────┬─────┘   └────┬─────┘
                                    │  SELECT only  │  write (behind review)
                               ┌────▼───────────────▼────┐
                               │       PostgreSQL        │
                               └────▲────────────────────┘
                                    │ write (via worker)
                      ┌─────────────┴─────────────┐
                      │   Worker (ingestion)      │
                      └─────────────┬─────────────┘
                                    │ 8001 (fetch request)
                            ┌───────▼────────┐  ✗ no route to DB
                            │  Fetcher (SSRF │────────────▶ Internet (untrusted URLs)
                            │   -hardened)   │
                            └────────────────┘
```

The sharpest boundary is **the fetcher**: it is the only component that touches untrusted URLs,
and it is network-isolated so it *cannot reach the database* — enforced in docker-compose
networks and, in AWS, by security groups (ADR-0013). An SSRF there cannot become data access.

## 3. Threats & mitigations

### Public API / frontend
- **Injection (SQLi, XSS).** Mitigated: SQLAlchemy ORM with parameterised queries only (no
  string-built SQL); Pydantic/FastAPI validate and type every input; the API returns JSON and the
  frontend never renders raw HTML from data; a strict `Content-Security-Policy` (`default-src
  'none'`) plus `X-Content-Type-Options`, `X-Frame-Options: DENY`, COOP/CORP on every response.
- **Scraping / abuse / DoS.** Mitigated: per-IP rate limiting (slowapi); the API is read-only, so
  there is no state to corrupt. Residual: a determined attacker can still scrape public data —
  acceptable, it is public by design.
- **CORS misuse.** Mitigated: explicit allowed origins (never `*`) with credentials.

### Admin / editorial
- **Account takeover.** Mitigated: Argon2id password hashing; server-side sessions (hashed token
  in an httpOnly cookie, not a JWT); optional TOTP MFA; roles (`editor`/`reviewer`/`admin`) so a
  single compromised editor cannot publish.
- **Unauthorised publish / tampering.** Mitigated: nothing auto-publishes; a reviewer/admin must
  move `approved → published`; every transition is changelogged *and* audit-logged (append-only),
  so tampering is attributable.
- **Privilege escalation.** Mitigated: role checks on every admin route; user management is
  admin-only.

### Ingestion pipeline
- **SSRF.** Mitigated: the fetcher allows http/https only; blocks private / loopback / link-local
  (incl. `169.254.169.254`), CGNAT and reserved ranges; re-resolves and re-checks **every redirect
  hop**; caps redirects, body size, and time — and has no network path to the DB. (Tested.)
- **Malicious content (XXE, zip bombs, oversized payloads).** Mitigated: XML parsed with
  `defusedxml`; size/time caps; feeds produce *unconfirmed leads only*, never a confirmed fact.
- **Data-poisoning / false attribution.** Mitigated: ingestion files candidates as `in_review`;
  root cause defaults to **"Undisclosed"** unless an official source states it (we never guess);
  a human confirms before publish.

### Supply chain / build
- **Vulnerable dependency or base image.** Mitigated: pinned deps + Dependabot; pip-audit, `npm
  audit`, Trivy (fs + image) fail CI on HIGH/CRITICAL; OS packages patched in Dockerfiles.
- **Malicious code / secret in a change.** Mitigated: Semgrep (SAST), gitleaks + GitHub secret
  scanning with **push protection**, least-privilege CI with pinned actions; images signed with
  Cosign keyless on deploy. The `vulnerable-demo` branch proves these gates block a bad PR.
- **IaC misconfiguration.** Mitigated: Checkov on the Terraform (0 failed / documented skips).

### Infrastructure (AWS)
- **Exposed data store / lateral movement.** Mitigated: RDS in private subnets, encrypted (KMS),
  reachable only from the backend/worker security groups; the fetcher SG has no DB path; least-
  privilege IAM scoped to this stack's secret and key; VPC flow logs; TLS at the ALB.
- **Secret exposure.** Mitigated: DB password generated by Terraform into Secrets Manager,
  injected via ECS secrets — never in code, env, tfvars, or git.

## 4. Accepted risks / limitations

- **Public data is scrapable.** By design; there is nothing secret to protect on the read side.
- **Single-AZ RDS, deletion protection off** in the demo Terraform — a documented cost trade-off,
  flipped on for real production (ADR-0013).
- **DAST is report-only** today; promoting it to a hard gate is a documented next step (ADR-0014).
- **Secret scanners miss non-credential-shaped strings** — demonstrated and documented
  (`docs/vulnerable-demo.md`); mitigated by layering (Semgrep + gitleaks + push protection).
- **No formal WAF / DDoS protection** on the demo infra (a WAF is a documented prod add-on).

## 5. Methodology note

This follows a lightweight STRIDE-by-component approach appropriate to the project's size. The
guiding principle throughout is **defense in depth**: no single control is trusted alone — the
SSRF guard *and* network isolation, the review workflow *and* the audit log, Semgrep *and*
gitleaks *and* push protection.
