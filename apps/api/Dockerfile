# syntax=docker/dockerfile:1.7

FROM node:22.12.0-alpine AS base
RUN apk add --no-cache libc6-compat openssl python3 make g++
RUN npm install -g pnpm@10.33.4
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/config/package.json packages/config/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/admin/package.json apps/admin/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY packages ./packages
COPY apps/api ./apps/api
COPY turbo.json ./
RUN pnpm --filter @wearehere/contracts build
RUN DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/wearehere?schema=public pnpm --filter @wearehere/api prisma:generate
RUN pnpm --filter @wearehere/api build
RUN pnpm --filter @wearehere/api deploy --prod --legacy /out

FROM node:22.12.0-alpine AS runner
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S wearehere && adduser -S wearehere -G wearehere
COPY --from=build --chown=wearehere:wearehere /out ./
COPY --from=build --chown=wearehere:wearehere /app/apps/api/dist ./dist
COPY --from=build --chown=wearehere:wearehere /app/apps/api/src/generated ./dist/generated
USER wearehere
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
