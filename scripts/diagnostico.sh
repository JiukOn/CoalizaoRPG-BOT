#!/usr/bin/env bash
systemctl show coalizao -p ActiveState -p NRestarts -p ActiveEnterTimestamp
basename "$(readlink -f /opt/coalizao/app/atual)"
find /var/lib/coalizao/backups -name 'coalizao-*.db' 2>/dev/null | wc -l | sed 's/^/backups: /'
df --output=pcent / | tail -1 | sed 's/^/disco usado:/'
journalctl -u coalizao --since '24 hours ago' -o cat | python3 -c '
import collections, json, sys
contagem = collections.Counter()
for linha in sys.stdin:
    try:
        r = json.loads(linha)
        erro = r.get("erro")
        tipo = erro.get("nome", "") if isinstance(erro, dict) else ""
        comando = r.get("nome", "") if r["msg"] in ("erro no comando", "comando lento") else ""
        contagem[(r["n"], r["msg"], comando, tipo)] += 1
    except (ValueError, KeyError, TypeError):
        contagem[("texto", "linha fora do formato", "", "")] += 1
for chave, n in sorted(contagem.items(), key=lambda x: -x[1])[:40]:
    print(n, *[c for c in chave if c])
'
