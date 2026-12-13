# Web front door: builds the web app, then serves it with nginx and forwards /api to the backend.
# Build from the repository root:  docker build -f deploy/proxy.Dockerfile -t podclass-proxy .
FROM node:24-alpine AS web
WORKDIR /w
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=web /w/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
