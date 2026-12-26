# Bot Coalizão

Bot de Discord do RPG de mesa **Coalizão**: fichas de personagem (Google Sheets), rolagens, testes de atributo, iniciativa, catálogo de itens e habilidades e o Oráculo (IA).

> O bot foi reescrito em TypeScript em 2026 (veja o [plano de migração](docs/PLANO-MIGRACAO.md)). O código antigo, em JavaScript, está arquivado na tag [`legado-v1`](https://github.com/JiukOn/CoalizaoRPG-BOT/tree/legado-v1). Guias para jogadores e mestres ficam no [site do bot](https://jiukon.github.io/CoalizaoRPG-BOT/).

## Estrutura

| Pasta            | Conteúdo                                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`           | Código novo (TypeScript, executado direto pelo Node, sem etapa de build)                                                                                                |
| `src/core/`      | Regras e dados do jogo, sem dependência do Discord                                                                                                                      |
| `src/config/`    | Leitura e validação das variáveis de ambiente                                                                                                                           |
| `src/sheets/`    | Leitura e escrita da planilha de fichas (layout em `layout.ts`)                                                                                                         |
| `src/storage/`   | Banco SQLite: vínculos jogador↔personagem, configurações, auditoria                                                                                                     |
| `src/bot/`       | Slash commands do Discord e o roteador de interações                                                                                                                    |
| `src/oraculo/`   | Oráculo (IA): seleção de contexto, prompt, adaptadores e cofre de chaves                                                                                                |
| `knowledge/`     | Textos do Oráculo: `public/` versionado (história em `public/historia/`, um arquivo por evento); `mestre/` fica fora do Git; `fontes/` guarda os originais e não é lida |
| `data/`          | Dados do jogo em JSON (itens, habilidades, efeitos, classes…)                                                                                                           |
| `tests/`         | Testes automatizados (Vitest)                                                                                                                                           |
| `scripts/`       | Ferramentas de linha de comando (ex.: validação dos dados)                                                                                                              |
| `site/`          | Site do GitHub Pages (VitePress): guias e referência                                                                                                                    |
| `docs/`          | Documentação, plano de migração e [deploy](docs/DEPLOY.md)                                                                                                              |
| `deploy/`        | Serviços do systemd e scripts da VM da Azure                                                                                                                            |
| `compartilhado/` | Regras em TypeScript usadas pelo bot e pelo VTT                                                                                                                         |
| `vtt/`           | [VTT Coalizão](vtt/README.md), a mesa virtual, com dependências, testes e estilo próprios                                                                               |
| `.github/`       | CI e atualização automática de dependências                                                                                                                             |

Mudança só em `vtt/` roda apenas os testes do VTT e não reinicia o bot. Mudança em `compartilhado/` ou nas dependências testa os dois e reinicia o bot.

## Requisitos

- Node.js **26** ou superior
- Uma aplicação de bot no [Discord Developer Portal](https://discord.com/developers/applications)
- Uma conta de serviço do Google com acesso à planilha de fichas

## Configuração local

```bash
npm install
cp .env.example .env   # depois preencha os valores
```

Coloque o JSON da conta de serviço do Google em `root/google.json` (a pasta é ignorada pelo Git).

## Comandos

| Comando                     | O que faz                                        |
| --------------------------- | ------------------------------------------------ |
| `npm run check`             | Roda tudo abaixo, na ordem do CI                 |
| `npm run typecheck`         | Verifica os tipos                                |
| `npm run lint`              | Verifica o estilo e erros comuns                 |
| `npm run format`            | Formata o código                                 |
| `npm test`                  | Roda os testes                                   |
| `npm run validate:data`     | Valida os JSON de `data/` (esquema e duplicatas) |
| `npm start`                 | Inicia o bot novo                                |
| `npm run commands:register` | Registra os slash commands no Discord            |
| `npm run validate:sheet`    | Confere a planilha real contra o layout esperado |
| `npm run site:dev`          | Abre o site (`site/`) localmente                 |
| `npm run site:build`        | Gera a referência e constrói o site              |

## Dados do jogo

Os arquivos de `data/` são validados por esquema a cada push. Para adicionar um item, habilidade ou efeito, edite o JSON e rode `npm run validate:data`: ele aponta campos inválidos, nomes repetidos e IDs duplicados.

## Oráculo (IA)

Cada pessoa traz as próprias chaves de IA (BYOK): jogadores e mestres usam `/ia chave` para cada provedor que quiserem (Google Gemini, Anthropic Claude e/ou Azure OpenAI/Foundry), e o Oráculo responde a cada um com a chave dele. Nenhuma chave é do servidor nem é compartilhada. Uma chave basta; com mais, as outras viram reserva automática. Dá para escolher o provedor preferido (`/ia preferido`) e o modelo de cada provedor (`/ia modelo`), ou deixar o bot decidir. Cada chave é testada antes de ser guardada e fica cifrada (AES-256-GCM) no banco com a `ORACULO_CHAVE_MESTRA` do `.env`, ligada ao ID de quem a cadastrou; sem essa variável o Oráculo fica desligado. Chaves do modelo antigo (uma por servidor) viram, na partida, chaves pessoais de quem as cadastrou.

Os prompts são os mesmos para todos os provedores. A persona fica em `knowledge/oraculo.md`; a cada pergunta um orquestrador (`src/oraculo/orquestrador.ts`) planeja a resposta (assunto, personagens citados, se pede o que veio antes ou depois, tamanho) e chama em paralelo os especialistas de `src/oraculo/especialistas.ts`: regras, cronista (eventos inteiros e em ordem, com quem aparece em cada um), personagens (o que cada citado fez em cada momento) e catálogo; a ficha do personagem ativo vai junto. Os IDs internos dos eventos nunca chegam à resposta. Jogadores só recebem `knowledge/public/`; o mestre também recebe o conteúdo secreto (bestiário e segredos), que **não é versionado**: fica em `knowledge/mestre/` localmente (ignorada pelo Git) e em `/etc/coalizao/mestre` na VM, apontado por `CONHECIMENTO_MESTRE_DIR`. Há espera de 20 s por pessoa, teto diário por pessoa e memória de 10 trocas por 24 h, com as antigas resumidas para a IA, que `/oraculo esquecer` apaga.

## Segurança

Nunca versione `.env`, `root/`, chaves `.pem` ou qualquer credencial — todos estão no `.gitignore`. Se uma credencial vazar, revogue-a no serviço de origem (Discord, Google, provedor de IA) antes de qualquer outra coisa.
