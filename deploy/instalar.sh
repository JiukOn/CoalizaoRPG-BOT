#!/usr/bin/env bash
# Prepara a VM para rodar o bot. Rode uma vez como root, de dentro de uma cópia do repositório:
#   sudo bash deploy/instalar.sh
# Pode rodar de novo sem problema (por exemplo, depois de mudar os arquivos de deploy/).
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "rode com sudo" >&2
  exit 1
fi

DIR=$(cd "$(dirname "$0")" && pwd)
NODE=$(command -v node || true)
if [ -z "$NODE" ]; then
  echo "node não encontrado no PATH; instale o Node 26 antes" >&2
  exit 1
fi
NODE=$(readlink -f "$NODE")
NODE_DIR=$(dirname "$NODE")

command -v git >/dev/null || apt-get install -y -qq git

# Usuário sem login, dono só das versões baixadas e do banco.
if ! id coalizao >/dev/null 2>&1; then
  useradd --system --home-dir /var/cache/coalizao --no-create-home --shell /usr/sbin/nologin coalizao
fi

install -d -o root -g root -m 755 /opt/coalizao /opt/coalizao/bin
install -d -o coalizao -g coalizao -m 755 /opt/coalizao/app /opt/coalizao/app/releases
install -o root -g root -m 755 "$DIR/atualizar.sh" /opt/coalizao/bin/atualizar.sh

# Segredos: só root escreve; o bot só lê.
install -d -o root -g coalizao -m 750 /etc/coalizao
if [ ! -f /etc/coalizao/env ]; then
  cat >/etc/coalizao/env <<'EOF'
# Configuração do bot na VM. Preencha e rode: sudo systemctl restart coalizao
DISCORD_TOKEN=
DISCORD_APPLICATION_ID=
DISCORD_GUILD_ID=
GOOGLE_SHEET_ID=
GOOGLE_CREDENTIALS_FILE=/etc/coalizao/google.json
DATABASE_FILE=/var/lib/coalizao/coalizao.db
ALLOWED_GUILD_IDS=
ORACULO_CHAVE_MESTRA=
CONHECIMENTO_MESTRE_DIR=/etc/coalizao/mestre
LOG_LEVEL=info
EOF
  echo "criei /etc/coalizao/env: preencha os valores"
fi
chown root:coalizao /etc/coalizao/env
chmod 640 /etc/coalizao/env
if [ -f /etc/coalizao/google.json ]; then
  chown root:coalizao /etc/coalizao/google.json
  chmod 640 /etc/coalizao/google.json
fi

if [ -d /etc/coalizao/mestre ]; then
  chown -R root:coalizao /etc/coalizao/mestre
  chmod 750 /etc/coalizao/mestre
  find /etc/coalizao/mestre -type f -exec chmod 640 {} +
fi

for unidade in coalizao.service coalizao-atualizar.service; do
  sed -e "s|@NODE@|$NODE|g" -e "s|@NODE_DIR@|$NODE_DIR|g" "$DIR/$unidade" \
    >"/etc/systemd/system/$unidade"
done
systemctl daemon-reload
systemctl enable coalizao.service >/dev/null

if grep -q '^DISCORD_TOKEN=.\+' /etc/coalizao/env && [ -f /etc/coalizao/google.json ]; then
  systemctl restart coalizao.service
  echo "bot (re)iniciado. Acompanhe com: journalctl -u coalizao -u coalizao-atualizar -f"
else
  echo "falta preencher /etc/coalizao/env ou copiar /etc/coalizao/google.json; o bot não foi iniciado"
fi
