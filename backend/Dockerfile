# CP400V Final Project - backend API image
#
# Multi-stage build. The first stage installs production dependencies; the
# runtime stage copies only what is needed to run. This keeps the attack
# surface small (no compilers, no dev dependencies) and the image cache-friendly.

# ---------- Stage 1: dependencies ----------
# Pinned to a specific minor version of a slim, officially published base image
# rather than :latest, so a rebuild is reproducible (Phase 4: trusted sources).
FROM node:22.20-alpine3.21 AS deps

WORKDIR /app
COPY package.json package-lock.json* ./
# npm ci installs exactly the locked tree; --omit=dev drops dev dependencies.
RUN npm ci --omit=dev || npm install --omit=dev

# ---------- Stage 2: runtime ----------
FROM node:22.20-alpine3.21 AS runtime

# Keep the base packages current, then drop the package index again.
RUN apk upgrade --no-cache

ENV NODE_ENV=production \
    PORT=4000 \
    NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

# The node image already ships an unprivileged "node" user (uid 1000). Files are
# owned by root and merely readable by it, so the running process cannot modify
# its own code even if it is compromised.
COPY --from=deps --chown=root:root /app/node_modules ./node_modules
COPY --chown=root:root package.json ./
COPY --chown=root:root src ./src
COPY --chown=root:root scripts ./scripts

# Never run as root inside a container.
USER node

EXPOSE 4000

# Container-level health check. Compose uses it to order startup and to restart
# an unhealthy instance; it mirrors the load-balancer probe in the design.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Exec form so the process is PID 1 and receives SIGTERM directly, which is
# what makes the graceful shutdown in server.js actually run.
CMD ["node", "src/server.js"]
