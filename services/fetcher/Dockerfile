# Isolated fetcher image. Non-root, minimal surface.
FROM python:3.15.3-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Apply OS security updates so the base carries no fixable HIGH/CRITICAL CVEs.
# hadolint ignore=DL3005
RUN apt-get update && apt-get -y upgrade && rm -rf /var/lib/apt/lists/*

RUN groupadd --system app && useradd --system --gid app --home /app app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Drop pip from the runtime image: nothing installs packages at run time, so it
# is pure attack surface. It also removes a false positive — pip vendors a
# CycloneDX SBOM (pip/_vendor/bom.cdx.json) advertising setuptools 70.3.0, and
# Trivy reads that SBOM and reports CVE-2025-47273 against it. No setuptools is
# actually installed in this image (the slim base ships none), so the finding
# cannot be fixed by upgrading anything; the stale metadata has to go.
RUN pip uninstall --yes pip

COPY . .

USER app
EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
