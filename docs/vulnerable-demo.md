# The vulnerable-demo branch — proof the pipeline catches real issues

A security pipeline is only worth anything if it actually *blocks* bad code. The
`vulnerable-demo` branch exists to prove this one does. It plants known-bad code,
config, and dependencies, opens a pull request to `main`, and lets CI block it.

- **Branch:** `vulnerable-demo` (never merges to `main`).
- **PR:** [#13 — DO NOT MERGE](https://github.com/raktimkakati01/breachatlas/pull/13).
- **Result:** CI **fails**. `main` never contains any of the planted code.

## What was planted, and what caught it

From one CI run on the PR:

| Planted issue | File | Gate | Result |
|---|---|---|---|
| Command injection, SQL injection, MD5 password hashing, `eval` of input | `services/backend/app/_insecure_demo.py` | **SAST — Semgrep** | ✗ **blocked** (4 findings) |
| Public, unencrypted S3 bucket + a `0.0.0.0/0` security group | `infra/terraform/_insecure_demo.tf` | **IaC — Checkov** | ✗ **blocked** (many `CKV_AWS_*`) |
| `requests==2.19.1` (known CVEs, e.g. CVE-2018-18074) | `requirements.txt` | **SCA — pip-audit** | ✗ **blocked** |
| same, scanned on the filesystem | ″ | **SCA — Trivy fs** | ✗ **blocked** |
| same, scanned inside the built image | ″ | **Image scan — Trivy** | ✗ **blocked** |
| old `requests` conflicts with the stack | ″ | **Tests & lint** | ✗ **failed to install** (a build break, not a security rule) |
| Hardcoded placeholder token `demo_tok_…` | `_insecure_demo.py` | **Secret scan — gitleaks** | ✓ *passed — not flagged* |

**Five independent gates block the merge.** Even if one tool misses something, the
others still stop the PR — that is what defense-in-depth buys you.

## The honest part: a secret that slipped through

The planted hardcoded token was **not** caught — gitleaks passed, and Semgrep's
four findings were the four *code* flaws, not the token. That is not a bug in the
setup; it is how secret scanners work, and it is worth understanding:

- Secret scanners match **credential-shaped** strings — high entropy, or a known
  provider format (`AKIA…` for AWS, `ghp_…` for GitHub, Slack webhooks, …).
- A deliberately fake `demo_tok_7f3b…` placeholder is low-entropy and matches no
  provider pattern, so it reads as ordinary code, not a secret.
- A **real** leaked secret would be caught — and, because push protection is
  enabled (Phase 9), GitHub would **block the push** before CI even ran.

So the lesson cuts both ways: the pipeline is strong (five gates blocked the PR),
and no single tool is complete (lean on layers, and know each tool's blind spots).

## Reproduce it

```bash
git fetch origin vulnerable-demo
git log origin/vulnerable-demo -1      # the planted commit
gh pr checks 13                        # the failing CI checks
```

Do not merge PR #13. To retire the demo, close the PR and delete the branch; the
planted code only ever lived on that branch.
