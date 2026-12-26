FROM node:26-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ENV PORT=5173
EXPOSE 5173

CMD ["node", "src/server/start.ts"]
