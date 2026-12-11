FROM node:26-bookworm-slim AS build
WORKDIR /app
ARG VITE_ANALYTICS_URL=http://localhost:8000
ENV VITE_ANALYTICS_URL=${VITE_ANALYTICS_URL}
COPY apps/dashboard/package.json apps/dashboard/pnpm-lock.yaml ./
RUN npm install --global pnpm@11.25.0 && pnpm install --frozen-lockfile
COPY apps/dashboard/ ./
RUN pnpm build
FROM nginx:1.31-alpine
COPY infrastructure/docker/dashboard.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 3000
