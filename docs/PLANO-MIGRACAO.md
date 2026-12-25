# Plano de migração e melhoria — Bot Coalizão

> **Documento histórico.** Ele registra o plano original, e parte das decisões abaixo mudou. Para saber como o bot funciona hoje, veja o [README](../README.md) e o [guia de hospedagem](DEPLOY.md).

> **Atualização (2026-12-09):** a hospedagem escolhida foi uma **VM Linux** na Azure (Standard_B2ats_v2, Ubuntu 24.04, Node 26), ou seja, o plano B da seção 9 virou o principal. A fase 0 (protótipo em Functions) foi dispensada. O bot novo usa conexão de gateway (discord.js) com slash commands; as fases de núcleo, planilha, armazenamento (SQLite em disco no lugar do Table Storage), comandos, Oráculo/BYOK e site continuam valendo.

Escrito em 2026-12-09. Estado de partida: bot discord.js com prefixo `!`, um commit, rodando localmente, fichas em Google Sheets, Oráculo em Gemini com prompt único de ~39 mil tokens.

## 1. Objetivo

- Bot funcionando 24h na Azure com custo próximo de zero (conta Azure for Students, US$ 100/ano).
- Código atualizado, organizado, testado e seguro.
- Leitura da planilha de fichas alinhada ao layout atual.
- Vínculo real entre usuário do Discord e personagem.
- Oráculo mais barato, mais preciso e com chave própria por servidor (BYOK) para Google, Azure e Claude.
- Site no GitHub Pages com documentação, explicação do sistema e botão para adicionar o bot a um servidor.
- Tudo automatizado por GitHub Actions.

## 2. Arquitetura alvo

```
Discord ──HTTPS──> Azure Functions (interactions)
                     │  responde em <3s (ou "pensando…")
                     ├─> Fila (Storage Queue) ─> Function worker ─> Discord (follow-up)
                     │                              ├─> Google Sheets (fichas)
                     │                              └─> Provedor de IA (BYOK)
                     └─> Table Storage (config, vínculos, iniciativa, memória, chaves cifradas)

GitHub ── Actions ──> testes, deploy na Azure, registro de comandos, janela de sessão
       └─ Pages ────> site de documentação + botão "Adicionar ao servidor"
```

Decisões de base:

| Tema | Decisão | Motivo |
|---|---|---|
| Linguagem | TypeScript, Node LTS atual | tipos pegam os erros que hoje só aparecem em produção |
| Transporte | Slash commands por HTTP (sem discord.js, sem gateway) | não precisa de servidor ligado; não precisa da intent privilegiada de conteúdo de mensagem |
| Computação | Azure Functions, plano Consumption | cobra só por execução; cota gratuita mensal |
| Dados do bot | Azure Table Storage | centavos por mês; já existe na conta de armazenamento do Functions |
| Fichas | Google Sheets continua sendo a fonte da verdade | o grupo já edita lá |
| Infra | Bicep, um único grupo de recursos | nada esquecido cobrando; recriável do zero |
| Site | VitePress publicado no GitHub Pages | Markdown, grátis |

O código é dividido em **núcleo** (regras, dados, ficha, IA) e **adaptadores** (Discord HTTP, Azure). Trocar para VM ou outro provedor depois é trocar o adaptador.

## 3. Estrutura do repositório

```
src/
  core/        dados do jogo, rolagens, regras de teste, modelo de ficha
  sheets/      mapa do layout, cliente, validação de abas
  storage/     repositórios (servidores, vínculos, iniciativa, memória, chaves)
  ai/          interface de provedor, google / azure / anthropic, montagem de prompt
  discord/     verificação de assinatura, roteador, comandos, componentes, cliente REST
  functions/   interactions (HTTP), worker (fila), warmup (timer)
knowledge/     regras em Markdown: public/ e mestre/
data/          itens, habilidades, efeitos, classes… (JSON validado)
infra/         Bicep
site/          documentação (VitePress)
scripts/       registrar comandos, validar dados, migrar prompt
tests/
.github/workflows/   ci, deploy, pages, sessao
```

## 4. Fases

Cada fase termina com algo funcionando e testável. Nenhuma fase desliga o bot atual antes da fase 6.

### Fase 0 — Protótipo de viabilidade (decide o resto)

- Function mínima que verifica a assinatura do Discord e responde `/ping`.
- Medir partida a frio com e sem aquecimento por timer.
- **Critério**: resposta inicial abaixo de 3 s de forma consistente com aquecimento ligado.
- Se falhar: plano B é VM B1s com liga/desliga por GitHub Actions (seção 9). O núcleo não muda.

### Fase 1 — Limpeza e fundação

- Remover `node_modules` e `.env` do controle de versão; `.gitignore` correto; `.env.example`.
- TypeScript, ESLint, Prettier, Vitest, build com esbuild em arquivo único (reduz partida a frio).
- Workflow de CI: lint, tipos, testes, validação dos JSON.
- README com configuração local.
- Corrigir `data/itens.json` (75 nomes duplicados) e criar esquema de validação para todos os dados.

### Fase 2 — Núcleo do jogo

- Portar rolagens e regras de `teste`, `investigar`, `furtividade` para funções puras com uma única tabela de classificação (hoje há três versões divergentes).
- Índices de busca normalizados (sem acento, sem caixa) para itens, habilidades, espécies.
- Testes unitários cobrindo cada faixa de resultado.

### Fase 3 — Planilha

- Mapa único do layout: bloco principal (linhas 1–33), campos novos (Apelido, Altura, Aniversário, Tendências), habilidades (J18–J26), blocos secundários (a cada 34 linhas), aba da guilda.
- Leitura da ficha inteira em uma chamada, cache de 30–60 s.
- Validador que compara cada aba com o modelo `Base` e lista divergências (comando do mestre).
- Escrita só em células da lista permitida, sempre como texto puro (impede fórmula injetada).
- Cliente próprio com JWT via WebCrypto (as bibliotecas atuais são pesadas para Functions).
- Erros distintos: aba não existe / sem permissão / API fora do ar.

### Fase 4 — Armazenamento e identidade

Tabelas (todas particionadas por `guildId`, desde o início):

| Tabela | Conteúdo |
|---|---|
| `Guilds` | ID da planilha, cargos de jogador e mestre (por ID), horário de sessão, provedor de IA |
| `Links` | usuário do Discord → personagem(ns), personagem ativo, quem aprovou |
| `Initiative` | ordem de iniciativa por canal |
| `OracleMemory` | últimas trocas por usuário, com expiração |
| `Secrets` | chaves de IA cifradas |
| `Audit` | quem editou o quê na ficha |

- `/vincular` (mestre aprova) substitui a identidade por apelido.
- Sessões de criação de ficha deixam de existir: viram formulários, sem estado pendurado.

### Fase 5 — Comandos

| Hoje | Novo |
|---|---|
| `!rolar`, `!teste`, `!investigar`, `!furtividade` | `/rolar`, `/teste`, `/investigar`, `/furtividade` com opções tipadas |
| `!minhaficha`, `!inventario`, `!equipamento` | `/ficha` com abas (botões), incluindo habilidades |
| `!novaficha` | `/ficha criar` com formulários e menus de seleção |
| `!editarficha` (quebrado) | `/ficha editar`, com registro em `Audit` |
| `!apelido` | `/vincular`, `/personagem trocar` |
| `!item`, `!list` | `/item`, `/habilidade`, `/lista` com autocompletar |
| `!iniciativa` | `/iniciativa` por canal |
| `!oraculo` | `/oraculo` |
| — | `/configurar` (admin): planilha, cargos, IA |
| — | `/guilda` (aba da guilda) |

Permissões por cargo configurado em `/configurar` e pelas permissões nativas de slash command. Menções desativadas em todas as respostas.

### Fase 6 — Oráculo e BYOK

**Conhecimento**
- Quebrar o prompt atual em arquivos Markdown por tema em `knowledge/`.
- Separar `public/` (regras, listas) de `mestre/` (segredos que os jogadores ainda não viram; bestiário, documentos e registros já entregues ficam em `public/`). Jogador só recebe `public/`. Como o repositório é público, `mestre/` fica fora do Git (`.gitignore`) e vai para a VM junto com os outros segredos.
- Remover do prompt o que já existe em `data/` (itens, habilidades); o modelo recebe só o que a pergunta precisa.
- Seleção de seções por palavras-chave e tema; meta de 2–4 mil tokens por pergunta em vez de 39 mil.

**Provedores (BYOK)**
- Interface única: `gerar({ sistema, mensagens, imagem? }) → texto`.
- Adaptadores: Google (Gemini), Azure (OpenAI / Foundry: endpoint + deployment + chave), Anthropic (Claude).
- Mesmos prompts para todos; cada adaptador só traduz o formato e define o modelo padrão. Modelo é configurável e os padrões são conferidos na documentação oficial na hora de implementar.
- Chamadas por `fetch`, sem SDKs, para manter o pacote pequeno.

**Chaves**
- Uma configuração de IA **por servidor**, definida por um administrador em `/configurar ia`.
- Chave entra por formulário com resposta efêmera, é testada com uma chamada mínima e nunca é exibida de novo (só os 4 últimos caracteres).
- Guardada cifrada (AES-256-GCM) com chave mestra que vive só nas configurações do Function App.
- `/configurar ia remover` apaga. Nada de chave em log.
- Sem chave configurada, o Oráculo responde que não está configurado; opcionalmente o dono do bot define uma chave padrão para o próprio servidor.

**Uso**
- Cooldown por usuário e teto diário por servidor.
- Memória curta por usuário (`OracleMemory`).
- Ficha do personagem enviada como bloco de dados delimitado (texto de jogador não vira instrução).
- Erros distintos: chave inválida, cota esgotada, serviço fora do ar.

### Fase 7 — Azure e automação (feita na VM, plano B)

A hospedagem ficou na VM `CoalizaoBotUS`, em North Central US e sem IP público (seção 9). Detalhes e passo a passo em [DEPLOY.md](DEPLOY.md).

- `deploy/`: serviços do systemd (`coalizao` e `coalizao-atualizar`), script de instalação e papel mínimo da Azure.
- Workflows:
  - `ci.yml` — a cada push e PR.
  - `deploy.yml` — com o CI verde na `main`, aponta o ramo `producao` para o commit e reinicia o bot se a VM estiver ligada. A VM baixa o `producao` a cada início e registra os slash commands. Login na Azure por OIDC com identidade gerenciada (sem senha no GitHub).
  - `sessao.yml` — liga a VM às 14:00 e desaloca às 03:00 (Brasília); também manual, para sessão extra.
  - `pages.yml` — fica para a fase 8.
- Segredos do bot só na VM, em `/etc/coalizao/`; no GitHub só os IDs da identidade.

### Fase 8 — Site no GitHub Pages (feita)

- VitePress em `site/`, publicado por `.github/workflows/pages.yml` em `https://jiukon.github.io/CoalizaoRPG-BOT/`.
- Páginas: início com o botão **Adicionar ao servidor**, guia do jogador, guia do mestre, instalação, Oráculo e chaves de IA, privacidade e termos.
- Referência gerada por `scripts/gerar-site.ts` a partir de `data/` e dos comandos: comandos, opções de criação, habilidades, itens e efeitos.
- O link de convite usa a variável `DISCORD_APPLICATION_ID` do repositório; sem ela, o botão leva ao guia de instalação.

### Fase 9 — Virada

Feito no código:

- Código antigo arquivado na tag `legado-v1` e removido da `main`, junto com as dependências que só ele usava (`@google/generative-ai`, `google-spreadsheet`).
- Conteúdo secreto do mestre fora do Git (`knowledge/mestre/` ignorada; na VM, `/etc/coalizao/mestre`).

Falta fazer com o bot no ar (precisa da VM e do Discord):

1. Revogar as credenciais que estavam no `.env` do commit antigo (token do Discord e chave do Gemini) e gerar novas.
2. Seguir `docs/DEPLOY.md`: identidade na Azure, ambiente `producao` no GitHub, preparar a VM.
3. Desligar o bot antigo e subir o novo; testar num canal de teste.
4. Gerar o código de cada um dos 14 personagens atuais com `/vinculo codigo` e passar a cada jogador, que entra com `/personagem entrar` (ou vincular direto com `/vinculo aprovar`).
5. Ativar o GitHub Pages (fonte: GitHub Actions) e a variável `DISCORD_APPLICATION_ID`.

## 5. Multi-servidor

Pôr um botão de convite público transforma o bot em multi-servidor. O plano já trata isso desde a fase 4 (tudo particionado por servidor), mas a liberação é gradual:

1. Até a fase 9: só o servidor do grupo.
2. Depois: convite aberto, cada servidor com a própria planilha e a própria chave de IA.

O conteúdo de `knowledge/mestre/` é da campanha do grupo e **não** vai para outros servidores; cada servidor teria o próprio espaço de notas do mestre (fora do escopo inicial).

## 6. Segurança

- Assinatura Ed25519 do Discord verificada em toda requisição.
- Nenhum segredo no repositório; verificação de segredos no CI.
- Escopo mínimo na conta de serviço do Google; planilha compartilhada só com ela.
- Entradas validadas por esquema; limites de tamanho; anexos só de imagem e com teto.
- Chaves de terceiros cifradas, nunca logadas, removíveis.
- Dependências atualizadas automaticamente (Dependabot).

## 7. Custo estimado

| Item | Custo |
|---|---|
| Azure Functions | dentro da cota gratuita |
| Armazenamento (tabelas, fila) | centavos por mês |
| GitHub Actions e Pages (repositório público) | grátis |
| Google Sheets | grátis |
| IA | paga por quem configurou a chave |

Estimativas; a cota gratuita do Functions e o comportamento de partida a frio são confirmados na fase 0.

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Partida a frio estoura os 3 s do Discord | fase 0 mede; aquecimento; plano B em VM |
| Crédito de estudante acaba ou não renova | custo próximo de zero; núcleo portável para outro provedor |
| Guardar chaves de terceiros | cifragem, remoção fácil, documentação clara; liberar convite público só depois da virada |
| Layout da planilha muda de novo | mapa único + validador que acusa divergência |
| Cron do GitHub Actions atrasa ou é pausado após 60 dias sem atividade | o agendamento só controla aquecimento; o bot funciona sem ele |
| Escopo grande | fases independentes; bot antigo segue no ar até a fase 9 |

## 9. Plano B: VM

Se a fase 0 reprovar o Functions: VM B1s com o mesmo núcleo atrás de um adaptador de gateway, SQLite em disco, e `sessao.yml` passando a executar `az vm start` às 17:00 e `az vm deallocate` às 02:30. Custo estimado de US$ 60–100/ano conforme as horas gratuitas da conta.

## 10. Perguntas em aberto

1. O que são os 5 blocos secundários de cada aba (companheiros, invocações, outras formas)?
2. Um jogador pode ter mais de um personagem?
3. O bot deve ler e editar a aba da guilda?
4. O Oráculo pode ser dividido em conteúdo público e conteúdo só do mestre?
5. A chave de IA é por servidor (recomendado) ou cada jogador pode ter a sua?
6. O convite público é para valer, ou o bot fica restrito a servidores que você aprovar?
