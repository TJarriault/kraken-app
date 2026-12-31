FROM node:24-alpine AS development
WORKDIR /workspace

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci

COPY . .
RUN npm run build --workspace @kraken/shared \
  && chown -R node:node /workspace

ENV HOST=0.0.0.0 \
    PORT=3000 \
    NODE_ENV=development
USER node
EXPOSE 3000
CMD ["npm", "run", "dev:api"]

FROM development AS test
RUN npm test --workspace @kraken/api \
  && npm run typecheck --workspace @kraken/api

FROM development AS build
RUN npm run build --workspace @kraken/shared \
  && npm run build --workspace @kraken/api

FROM node:24-alpine AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --omit=dev --workspace @kraken/api --workspace @kraken/shared

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=production-dependencies --chown=node:node /app/package.json ./package.json
COPY --from=production-dependencies --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=production-dependencies --chown=node:node /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=node:node /workspace/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /workspace/apps/api/drizzle ./apps/api/drizzle
COPY --from=build --chown=node:node /workspace/packages/shared/dist ./packages/shared/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
