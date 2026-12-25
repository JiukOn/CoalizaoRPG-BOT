#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
openssl genrsa -out "$tmp/chave" 2048 2>/dev/null
node -e '
  const fs = require("node:fs");
  const [, chave, saida] = process.argv;
  fs.writeFileSync(saida, JSON.stringify({ client_email: "ci@example.com", private_key: fs.readFileSync(chave, "utf8") }));
' "$tmp/chave" "$tmp/google.json"
DISCORD_TOKEN=ci DISCORD_APPLICATION_ID=1 DISCORD_GUILD_ID=1 GOOGLE_SHEET_ID=ci \
  GOOGLE_CREDENTIALS_FILE="$tmp/google.json" DATABASE_FILE="$tmp/coalizao.db" \
  ORACULO_CHAVE_MESTRA=$(openssl rand -base64 32) \
  timeout 60 node src/main.ts --conferir
