# =============================================================================
# Matchwise — Auth Service
# Multi-stage build: builder installs all deps, production runs lean image
# =============================================================================

# ── Stage 1: builder ──────────────────────────────────────────────────────────
FROM node:24.22.1-alpine3.24 AS builder

LABEL maintainer="Matchwise Team"

WORKDIR /app

# Copy manifests first — layer cache is invalidated only when these change
COPY package*.json ./

# Install only runtime dependencies with exact lock-file versions
RUN npm ci --omit=dev

# Copy application source after deps to preserve cache on source-only changes
COPY src/ ./src/

# Migrations are applied at boot by src/config/migrate.js — they must ship in the image
COPY migrations/ ./migrations/

# ── Stage 2: production ───────────────────────────────────────────────────────
FROM node:24.22.1-alpine3.24 AS production

LABEL maintainer="Matchwise Team"

# curl is not included in node:24.22.1-alpine3.24 — install for health checks
# Rebuilt weekly (CI passes the ISO week): a restored layer cache would otherwise keep serving an old curl.
ARG APK_REFRESH=0
RUN apk add --no-cache --upgrade curl && : "apk-refresh=${APK_REFRESH}"

# Runtime starts node directly; npm/npx are build tools, not runtime dependencies.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Create a least-privilege non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

ENV NODE_ENV=production

# Copy only the artefacts produced by the builder stage
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src          ./src
COPY --from=builder /app/migrations   ./migrations
COPY --from=builder /app/package.json ./package.json

# Run as non-root for security
USER appuser

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3001/health || exit 1

CMD ["node", "src/server.js"]
