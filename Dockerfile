# syntax=docker/dockerfile:1
# Production image for Coolify (see CLAUDE.md). Next.js "standalone" output keeps
# the image small: only the files the server needs, not all of node_modules.

FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Reruns only when the lockfile changes; the npm cache survives between builds.
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Baked into the client JS at build time; Coolify passes it as a build argument.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN --mount=type=cache,target=/app/.next/cache npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/public ./public
# node owns .next, so the image optimizer can write its cache at runtime.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
