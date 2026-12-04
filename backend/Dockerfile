# PinnaPay CRM — API + frontend in one container.
# Built from the repo root (see ../docker-compose.yml) so the frontend
# folders are included and served by the backend.
FROM node:20-alpine

WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/ ./
COPY index.html /app/index.html
COPY assets /app/assets
COPY css /app/css
COPY js /app/js
COPY pages /app/pages

ENV NODE_ENV=production \
    PORT=4000 \
    FRONTEND_DIR=/app \
    UPLOADS_DIR=/app/uploads

EXPOSE 4000
CMD ["node", "src/server.js"]
