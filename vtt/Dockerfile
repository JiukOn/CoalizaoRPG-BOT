FROM node:26-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY compartilhado/package.json compartilhado/
COPY vtt/package.json vtt/
RUN npm ci --workspace vtt --workspace compartilhado

COPY compartilhado compartilhado
COPY vtt vtt

ENV PORT=5173
ENV VTT_DATA_DIR=/app/data
EXPOSE 5173

WORKDIR /app/vtt
CMD ["node", "src/server/start.ts"]
