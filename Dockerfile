FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
RUN npm run build && npm test

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 PATH="/opt/clipdock/bin:${PATH}"
WORKDIR /app
COPY requirements.txt ./
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 python3-venv ffmpeg \
    && python3 -m venv /opt/clipdock \
    && /opt/clipdock/bin/pip install --no-cache-dir -r requirements.txt \
    && yt-dlp --version && ffprobe -version && rm -rf /var/lib/apt/lists/*
COPY --from=web /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY lib ./lib
COPY app/api ./app/api
USER node
EXPOSE 3000
CMD ["node","server/index.mjs"]
