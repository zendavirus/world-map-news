# Bản online (Render free qua render.yaml, hoặc bất kỳ host Docker nào; host tự đặt PORT).
# Máy chủ không cần GPU: AI tóm tắt chạy trên GPU của người xem (Ollama trên máy họ hoặc WebGPU).
FROM node:24-slim

WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build && mkdir -p /app/server/data && chown -R node:node /app/server/data

ENV NODE_ENV=production \
    PORT=7860 \
    AI_PROVIDER=browser \
    BACKFILL_HOURS=24

USER node
EXPOSE 7860
CMD ["npm", "start"]
