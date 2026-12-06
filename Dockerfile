FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ARG APP_VERSION=0.2.2
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DATABASE_PATH=/data/nexus.db APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node LICENSE THIRD_PARTY_NOTICES.md ./
COPY --chown=node:node src/client/fonts/OFL.txt ./licenses/LiuJianMaoCao-OFL.txt
COPY --chown=node:node src/client/fonts/NotoSansSC-OFL.txt src/client/fonts/NotoSerifSC-OFL.txt src/client/fonts/LXGWWenKai-OFL.txt ./licenses/
COPY --chown=node:node src/client/fonts/ZhiMangXing-OFL.txt src/client/fonts/MaShanZheng-OFL.txt ./licenses/
COPY --chown=node:node src/client/fonts/manifest.json ./licenses/font-manifest.json
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server/index.js"]
