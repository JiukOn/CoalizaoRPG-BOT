# ── Dockerfile — VTT Coalizão (Node.js + Python 3.12 Hybrid Stack) ───────────
FROM node:22-bookworm-slim

# Instalar Python 3, pip e dependências básicas
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 1. Instalar dependências Python (FastAPI, Uvicorn, Pydantic)
COPY server/engine/requirements.txt ./server/engine/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r server/engine/requirements.txt

# 2. Instalar dependências Node.js
COPY package.json package-lock.json ./
RUN npm ci

# 3. Copiar o restante do código-fonte
COPY . .

# Expor portas padrão (5173: Frontend Vite, 3001: Server WS, 8000: Python Engine, 4001: Relay)
EXPOSE 5173 3001 8000 4001

CMD ["npm", "run", "dev"]
