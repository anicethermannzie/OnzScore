# =============================================================================
# OnzScore - model-data job (Python): backfill, daily odds, read-only ledger copy.
# A batch job, not a web service: no port, no health endpoint. It runs in its own container,
# never inside the production prediction-service.
# =============================================================================

FROM python:3.11.17-slim-trixie AS builder
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir --upgrade setuptools==84.2.1 \
  && pip install --no-cache-dir --user -r requirements.txt

FROM python:3.11.17-slim-trixie AS production

# Debian security fixes published after the base image was built (same practice as prediction-service).
ARG APT_REFRESH=2026-11-zlib
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && rm -rf /var/lib/apt/lists/* \
  && : "apt-refresh=${APT_REFRESH}"

RUN pip install --no-cache-dir --upgrade setuptools==84.2.1

RUN groupadd --system appgroup && useradd --system --gid appgroup appuser

WORKDIR /app
COPY --from=builder /root/.local /home/appuser/.local
COPY --chown=appuser:appgroup model_data ./model_data
COPY --chown=appuser:appgroup migrations ./migrations

ENV PATH=/home/appuser/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

USER appuser

CMD ["python", "-m", "model_data", "serve"]
