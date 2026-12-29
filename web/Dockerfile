ARG NODE_VERSION=26

FROM node:${NODE_VERSION}-alpine AS base

WORKDIR /app

COPY package.json ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS prod-deps

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm/store

FROM base AS build

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY . .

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

RUN pnpm run build && rm -rf .next/cache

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

CMD ["node", "server.mjs"]
