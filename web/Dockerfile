# syntax=docker/dockerfile:1

# One value for both stages: node_modules built under one major and run under
# another would build green. Keep it on the major `engines.node` in
# package.json names — that is what CI and App Platform's buildpack read, and
# this stack would otherwise drift from both with nothing failing.
ARG NODE_VERSION=26

# --- base --------------------------------------------------------------------
# The manifests and pnpm, shared by both installs below. pnpm-workspace.yaml
# carries the build-script policy, without which an install refuses to finish.
# Node 26 ships no corepack, so pnpm is installed with npm at the version
# `packageManager` pins, read rather than repeated.
FROM node:${NODE_VERSION}-alpine AS base

WORKDIR /app

# package.json alone first, so a lockfile-only change does not reinstall pnpm.
COPY package.json ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml ./

# --- production dependencies -------------------------------------------------
# The server needs `next` itself and nothing that built the app. It reads
# next.config.ts with its own bundled toolchain, so typescript does not have to
# be here for a .ts config. Installed here rather than in the runtime stage so
# that pnpm stays out of the runtime image. The store is a cache mount shared
# with the build stage's install, so a package is downloaded once, not twice.
FROM base AS prod-deps

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm/store

# --- build -------------------------------------------------------------------
FROM base AS build

# Lockfile-only install layer, reused whenever dependencies are unchanged.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY . .

# Next inlines NEXT_PUBLIC_* variables at build time, so they must be present
# here rather than at container start. Changing either requires a rebuild.
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_PRELUDE_APP_ID
ARG NEXT_PUBLIC_PRELUDE_SDK_KEY
ARG NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN
ARG NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_PRELUDE_APP_ID=$NEXT_PUBLIC_PRELUDE_APP_ID
ENV NEXT_PUBLIC_PRELUDE_SDK_KEY=$NEXT_PUBLIC_PRELUDE_SDK_KEY
ENV NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN=$NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN
ENV NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID=$NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID

# The Turbopack build cache is most of what `next build` leaves behind (~32 MB
# of a 38 MB .next) and the server never reads it, so it is dropped rather
# than copied into the runtime layer below. Deleted in the same step as the
# build, not a step after it: a `RUN` of its own leaves the cache sitting in the
# layer beneath, which the runtime image does not carry but CI's
# `cache-to: mode=max` exports along with every other stage's layers. The
# `COPY . .` above invalidates it on any source change anyway, so there is
# nothing to keep it for.
RUN pnpm run build && rm -rf .next/cache

# --- runtime -----------------------------------------------------------------
# Static JS and CSS variants are built into .next/precompressed. The runtime
# uses Node's built-in TypeScript support to share next.config.ts headers.
FROM node:${NODE_VERSION}-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts /app/server.mjs ./

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://localhost:3000/ || exit 1

# Run the HTTP server directly so SIGTERM reaches it as PID 1.
CMD ["node", "server.mjs"]
