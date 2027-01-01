# syntax=docker/dockerfile:1
# Build stage: Vite build on GitHub Actions, never on the small server.
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit
COPY . .
# Same-origin API: nginx proxies /api to the backend container,
# so no server IP or domain is baked into the bundle.
ARG VITE_BASE_URL=/
ARG VITE_PROXY_DOMAIN=/api
ARG VITE_PROXY_DOMAIN_REAL=/api
ARG VITE_STATIC_URL=/api/
ARG VITE_TERRAIN_URL=/terrain/
ARG VITE_SR_TILES_URL=/sr-tiles/
ENV VITE_BASE_URL=$VITE_BASE_URL \
    VITE_PROXY_DOMAIN=$VITE_PROXY_DOMAIN \
    VITE_PROXY_DOMAIN_REAL=$VITE_PROXY_DOMAIN_REAL \
    VITE_STATIC_URL=$VITE_STATIC_URL \
    VITE_TERRAIN_URL=$VITE_TERRAIN_URL \
    VITE_SR_TILES_URL=$VITE_SR_TILES_URL \
    VITE_PROXY_DOMAIN_SOCKET= \
    VITE_WUJIE_AI_URL=
RUN npm run build

# Runtime stage: nginx + static dist only, no Node, no node_modules.
FROM nginx:stable-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
