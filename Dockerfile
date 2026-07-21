FROM mcr.microsoft.com/playwright:v1.61.1-noble AS build

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM mcr.microsoft.com/playwright:v1.61.1-noble AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY --from=build /app/dist ./dist
COPY src/dashboard ./src/dashboard
COPY demo ./demo
COPY workflows ./workflows
COPY pipeline.json ./pipeline.json

RUN mkdir -p artifacts outputs

EXPOSE 5174

CMD ["node", "dist/src/api/cli.js", "--host", "0.0.0.0", "--port", "5174"]
