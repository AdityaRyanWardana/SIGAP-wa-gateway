FROM oven/bun:1.2-debian AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN bun install

COPY packages/shared ./packages/shared
COPY apps/api/src ./apps/api/src
COPY apps/web ./apps/web

WORKDIR /app/apps/web
RUN bun run build

FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4173
ENV RUNNING_IN_DOCKER=true
ENV TZ=Asia/Jakarta

COPY --from=builder /app/apps/web/build ./build
COPY --from=builder /app/apps/web/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared

EXPOSE 4173

CMD ["node", "build"]

