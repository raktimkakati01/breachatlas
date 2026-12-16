# Isolated fetcher image. Non-root, minimal surface.
FROM python:3.12.7-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Apply OS security updates so the base carries no fixable HIGH/CRITICAL CVEs.
# hadolint ignore=DL3005
RUN apt-get update && apt-get -y upgrade && rm -rf /var/lib/apt/lists/*

RUN groupadd --system app && useradd --system --gid app --home /app app

COPY requirements.txt .
# Install the dependencies, then drop pip in the same layer so it leaves no
# trace in the image. Nothing installs packages at run time, so pip is pure
# attack surface — and it vendors a CycloneDX SBOM (pip/_vendor/bom.cdx.json)
# advertising setuptools 70.3.0, which Trivy reads and reports as
# CVE-2025-47273. No setuptools is actually installed here (the slim base ships
# none), so that finding cannot be fixed by upgrading anything; the stale
# metadata has to go with pip.
RUN pip install --no-cache-dir -r requirements.txt \
    && pip uninstall --yes pip

COPY . .

USER app
EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
