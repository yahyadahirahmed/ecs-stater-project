# Build stage: compile TypeScript
FROM node:26-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY frontend/src ./frontend/src
RUN npm run build

# Production stage: run the app
FROM node:26-slim AS production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/index.js"]   
