FROM node:24-alpine AS builder
WORKDIR /app
COPY shared/ ./shared/
COPY backend/package*.json ./backend/
WORKDIR /app/backend
RUN npm ci --prefer-offline --no-audit
COPY backend/ .
RUN npm run build

# Node 24 LTS: ships the built-in node:sqlite driver (no native modules to build)
FROM node:24-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev --prefer-offline --no-audit
COPY --from=builder /app/backend/dist ./dist
# The defaults a new install starts from (the backend copies them to /data on first start);
# the family's own data.json never goes in the image
COPY backend/data.example.json backend/exercises.example.json ./
COPY backend/data.schema.json backend/exercises.schema.json backend/state.schema.json backend/exercise-pool.schema.json backend/lesson.schema.json ./
# The daily exercise pools ship with the image (new content arrives with an update)
COPY backend/exercise-pools ./exercise-pools
# Config, the database (routine.db) and legacy state files live on the /data volume
# Create uploads directory with proper permissions
RUN mkdir -p uploads && chown node:node uploads
# The build every STATE names (#147): the release's commit, from docker-build.yml; 'dev' for a local image.
# Last, so a new commit reruns nothing above it
ARG BUILD_ID=dev
ENV BUILD_ID=$BUILD_ID
EXPOSE 3000
CMD ["npm", "start"]