# Stage 1: Build Vite React application
FROM node:24.13.0-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=http://localhost:5001/api/v1
ARG VITE_OPERATIONS_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_OPERATIONS_API_URL=$VITE_OPERATIONS_API_URL

RUN npm run build

# Stage 2: Serve static assets with Nginx
FROM nginx:1.27-alpine

RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
