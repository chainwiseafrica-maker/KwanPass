# One image for both Node services (gateway, anchor). Build arg SERVICE picks which one runs.
FROM node:24-alpine
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY services/gateway ./services/gateway
COPY services/anchor ./services/anchor
# Workspace members the lockfile knows about but this image does not run.
COPY apps/web/package.json ./apps/web/package.json
RUN pnpm install --frozen-lockfile --filter @kwanpass/gateway... --filter @kwanpass/anchor...
ARG SERVICE
ENV SERVICE=${SERVICE}
WORKDIR /app/services/${SERVICE}
CMD ["pnpm", "start"]
