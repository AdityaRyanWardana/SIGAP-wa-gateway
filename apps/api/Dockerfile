FROM oven/bun:1.2-debian AS base
WORKDIR /app

# Install curl for Docker healthcheck & ca-certificates
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy workspace manifests
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install dependencies
RUN bun install

# Copy source code
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Generate Prisma Client
WORKDIR /app/apps/api
RUN bunx prisma generate

# Create persistent WA session directory
RUN mkdir -p /app/storage/wa-sessions

ENV NODE_ENV=production
ENV PORT=3000
ENV TZ=Asia/Jakarta

EXPOSE 3000

CMD ["bun", "run", "src/index.ts"]

