# Stage 1: Build shared + server TypeScript bundles
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/

# Include root devDependencies (e.g. TypeScript) in the build stage
RUN npm ci

COPY packages/shared ./packages/shared
COPY packages/server ./packages/server

RUN npm run build:server

# Stage 2: Minimal production runtime
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/
COPY packages/client/package.json ./packages/client/

RUN npm ci --omit=dev --workspace=@sliqdesk/shared --workspace=@sliqdesk/server

COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/server/dist ./packages/server/dist

USER node
EXPOSE 4000

CMD ["node", "packages/server/dist/index.js"]
