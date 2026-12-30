# Stage 1: Build React SPA with Vite
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/

# Include root devDependencies (e.g. TypeScript) in the build stage
RUN npm ci

COPY packages/shared ./packages/shared
COPY packages/client ./packages/client

RUN npm run build:client

# Stage 2: Serve static SPA and proxy API + Socket.IO same-origin
FROM nginx:1.27-alpine AS runtime
COPY packages/client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/packages/client/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
