# Isolated fetcher image. Non-root, minimal surface.
FROM python:3.15.3-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Apply OS security updates so the base carries no fixable HIGH/CRITICAL CVEs.
# hadolint ignore=DL3005
RUN apt-get update && apt-get -y upgrade && rm -rf /var/lib/apt/lists/*

# Create an unprivileged user to run the app. The ids are pinned so the image
# does not depend on whatever the base's useradd happens to allocate: a host
# that bind-mounts a volume, or a Kubernetes runAsUser check, needs a number it
# can predict, and `USER app` alone leaves the runtime to resolve a name that
# may not exist outside the container.
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid 10001 --home /app app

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

USER 10001:10001
EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
