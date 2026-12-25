# --- frontend ---
FROM node:22-alpine AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
COPY CHANGELOG.users.md /app/CHANGELOG.users.md
RUN npm run build

# --- backend ---
FROM node:22-alpine AS server
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# --- obraz docelowy ---
FROM node:22-alpine
ENV NODE_ENV=production WEB_DIST=/app/web/dist
WORKDIR /app/server
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/dist ./dist
COPY --from=server /app/server/migrations ./migrations
# Kroje pisma do raportu baterii w PDF
COPY --from=server /app/server/assets ./assets
COPY --from=server /app/server/package.json ./
COPY --from=web /app/web/dist /app/web/dist
# Pełna historia zmian: serwer oddaje ją tylko administratorowi
COPY CHANGELOG.md /app/CHANGELOG.md
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
