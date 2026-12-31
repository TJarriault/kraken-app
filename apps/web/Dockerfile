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

USER node
EXPOSE 5173
CMD ["npm", "run", "dev", "--workspace", "@kraken/web", "--", "--host", "0.0.0.0"]

FROM development AS test
RUN npm run typecheck --workspace @kraken/web \
  && npm run build --workspace @kraken/web

FROM development AS build
RUN npm run build --workspace @kraken/shared \
  && npm run build --workspace @kraken/web

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
