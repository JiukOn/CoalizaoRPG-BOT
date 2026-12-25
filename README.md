# VTT COALIZÃO

Mesa virtual para o RPG COALIZÃO (d20 e d4): mapa com névoa, fichas, combate, auras e um painel próprio para cada jogador no celular ou no computador.

## Como abrir a mesa

Você precisa do Node.js 22.18 ou mais novo. A versão LTS de [nodejs.org](https://nodejs.org) serve.

```bash
git clone https://github.com/JiukOn/VTT-Coalizao.git
cd VTT-Coalizao
npm install
npm start
```

O navegador abre em `http://localhost:5173`. No Windows, `.\vtt start` faz o mesmo que `npm start`.

A campanha fica guardada no navegador do Mestre, ligada a esse endereço. Use sempre o mesmo navegador e a mesma porta, e guarde uma cópia com Menu > Exportar campanha.

Depois de baixar uma atualização, rode `npm install` antes de abrir a mesa.

### Senha do Mestre

Sem senha, só o computador que roda o servidor pode entrar como Mestre. Para abrir o painel em outra máquina, ou para usar o Docker, defina a variável `MASTER_PASSWORD` antes de iniciar e digite a mesma senha na aba Servidor.

## Comandos

| Comando | O que faz |
| :--- | :--- |
| `npm start` | Liga o servidor e a tela e abre o navegador |
| `npm run dev` | O mesmo, sem abrir o navegador |
| `npm test` | Testa as regras e o servidor |
| `npm run test:e2e` | Abre o VTT em um navegador e testa a mesa de ponta a ponta |
| `npm run check` | Confere estilo, tipos, testes e build |

## Onde fica cada coisa

| Pasta | Conteúdo |
| :--- | :--- |
| `src/rules/` | Regras do COALIZÃO em TypeScript, usadas na tela e no servidor |
| `src/server/` | Partes do servidor já em TypeScript |
| `src/client/` | Telas novas do Mestre e do jogador |
| `server/src/` | Entrada do servidor e mensagens da mesa |
| `server/relay/` | Servidor opcional para jogar pela internet |
| `master/`, `player/`, `shared/` | Telas que ainda vão migrar para `src/` |
| `database/infodata/` | Acervo em JSON: heróis, itens, habilidades, criaturas |
| `data/` | Histórico de combate e dados em SQLite, criado ao abrir a mesa e fora do Git |
| `tests/e2e/`, `infra/tests/` | Testes |

O Ficha.txt vence qualquer divergência de regra.
