# BreachAtlas backend image. Runs as a non-root user (hardening from day one).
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

# Copy application code.
COPY . .

USER 10001:10001
EXPOSE 8000

# Simple container healthcheck against the public health endpoint.
# Exec form (a JSON array), not shell form: the probe then runs as python
# directly with no /bin/sh wrapper, so it gets no shell to misparse the quoting
# and leaves one fewer process in the container.
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/api/v1/health').status==200 else 1)"]

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
