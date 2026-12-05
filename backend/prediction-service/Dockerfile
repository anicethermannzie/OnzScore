# =============================================================================
# Matchwise — Prediction Service (Python/FastAPI)
# Multi-stage build: builder installs packages, production runs lean image
# =============================================================================

# ── Stage 1: builder ──────────────────────────────────────────────────────────
FROM python:3.11.17-slim-trixie AS builder

LABEL maintainer="Matchwise Team"

WORKDIR /app

# Install dependencies into a user-local directory for clean copying
COPY requirements.txt ./

RUN pip install --no-cache-dir --upgrade setuptools==84.2.1 \
  && pip install --no-cache-dir --user -r requirements.txt

# ── Stage 2: production ───────────────────────────────────────────────────────
FROM python:3.11.17-slim-trixie AS production

LABEL maintainer="Matchwise Team"

# curl for health checks (not present in python:3.11.17-slim-trixie by default).
# `apt-get upgrade` pulls the Debian security fixes published after the base image was
# built (the image shipped apt 3.0.3, CVE-2026-109518, fixed in 3.0.4). APT_REFRESH is a
# cache-buster: bump it to force this layer to rebuild when the base image has not changed,
# otherwise the build cache can keep serving the old, vulnerable packages.
ARG APT_REFRESH=2026-12-04-openssl
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends curl \
  # Debian DSA-6613-1 fixes CVE-2026-76844 and CVE-2026-85091 in zlib1g.
  && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' zlib1g)" ge '1:1.3.dfsg+really1.3.1-1+deb13u1' \
  # CVE-2026-107494 / CVE-2026-124709: reject cached vulnerable OpenSSL packages.
  && for package in libssl3t64 openssl openssl-provider-legacy; do \
       dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge '3.5.10-1~deb13u1' || exit 1; \
     done \
  && rm -rf /var/lib/apt/lists/* \
  && : "apt-refresh=${APT_REFRESH}"

RUN pip install --no-cache-dir --upgrade setuptools==84.2.1

# Create a least-privilege non-root user
RUN groupadd --system appgroup && useradd --system --gid appgroup appuser

WORKDIR /app

# Copy installed packages from builder; chown so appuser can read them
COPY --chown=appuser:appgroup --from=builder /root/.local /home/appuser/.local

# Copy application source
COPY src/ ./src/
COPY migrations/ ./migrations/

# Make the user-local bin available and set Python runtime flags
ENV PATH="/home/appuser/.local/bin:$PATH" \
    PYTHONPATH="/app" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Run as non-root for security
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:8000/health || exit 1

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
