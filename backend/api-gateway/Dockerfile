# =============================================================================
# Matchwise — API Gateway (Nginx)
# Single-stage: nginx:1.30.8-alpine is already minimal; no build step required
# =============================================================================

FROM nginx:1.30.8-alpine

LABEL maintainer="Matchwise Team"

# curl is needed for the health check (not present in nginx:1.30.8-alpine by default)
ARG APK_REFRESH=0
RUN apk upgrade --no-cache && apk add --no-cache curl && : "apk-refresh=${APK_REFRESH}"

# Remove the default welcome-page config shipped with the base image
RUN rm -f /etc/nginx/conf.d/default.conf

# Main nginx configuration
COPY nginx.conf /etc/nginx/nginx.conf

# Modular conf.d snippets (rate-limiting, security-headers, upstream)
COPY conf.d/ /etc/nginx/conf.d/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost/health || exit 1

# nginx drops from root to the unprivileged `nginx` user after binding port 80
CMD ["nginx", "-g", "daemon off;"]
