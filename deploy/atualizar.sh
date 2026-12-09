#!/usr/bin/env bash
# Põe no ar a versão do ramo `producao` do GitHub (repositório público, sem credencial).
# Roda como o usuário `coalizao`, via coalizao-atualizar.service, a cada início do bot.
# Cada versão fica em releases/<commit>; `atual` é um link trocado de forma atômica,
# então uma atualização que falhe no meio nunca deixa o bot sem código.
set -euo pipefail

REPO="${COALIZAO_REPO:-https://github.com/JiukOn/CoalizaoRPG-BOT.git}"
RAMO="${COALIZAO_RAMO:-producao}"
APP=/opt/coalizao/app
RELEASES="$APP/releases"
ATUAL="$APP/atual"
MANTER=3

if ! sha=$(git ls-remote "$REPO" "refs/heads/$RAMO" | cut -f1) || [ -z "$sha" ]; then
  echo "aviso: não consegui ler o ramo $RAMO; o bot sobe com a versão atual"
  exit 0
fi

if [ -e "$ATUAL" ] && [ "$(readlink -f "$ATUAL")" = "$RELEASES/$sha" ]; then
  echo "já está na versão $sha"
  exit 0
fi

echo "atualizando para $sha"
tmp="$RELEASES/.novo"
rm -rf "$tmp"
git clone --quiet --depth 1 --branch "$RAMO" "$REPO" "$tmp"
real=$(git -C "$tmp" rev-parse HEAD)
(cd "$tmp" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
rm -rf "${RELEASES:?}/$real"
mv "$tmp" "$RELEASES/$real"

ln -sfn "$RELEASES/$real" "$APP/.atual-novo"
mv -T "$APP/.atual-novo" "$ATUAL"
echo "versão $real no ar"

# Os slash commands mudam junto com o código.
if ! (cd "$ATUAL" && node scripts/register-commands.ts); then
  echo "aviso: não consegui registrar os comandos no Discord"
fi

# Guarda só as últimas versões, para poder voltar se precisar.
find "$RELEASES" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -printf '%T@ %p\n' \
  | sort -rn | tail -n +$((MANTER + 1)) | cut -d' ' -f2- | xargs -r rm -rf
