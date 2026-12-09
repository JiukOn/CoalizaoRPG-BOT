# Oráculo e chaves de IA

O Oráculo usa a chave de IA do próprio servidor (o famoso "traga sua chave"). Assim cada mesa escolhe o provedor, controla o gasto e pode remover a chave quando quiser. As perguntas e respostas são as mesmas em qualquer provedor; só muda o modelo que responde.

## Como o bot guarda a chave

- A chave é **testada antes de ser salva**: uma chave errada nunca fica guardada.
- Ela fica **cifrada** (AES-256-GCM) no banco do bot e nunca aparece em mensagens ou logs. O bot só mostra os 4 últimos caracteres, para você saber qual está configurada.
- `/configurar ia` com **Remover chave** apaga a chave na hora.

## O que vai para o provedor

A cada pergunta o bot envia ao provedor: a pergunta, as últimas mensagens da conversa com o Oráculo, trechos relevantes das regras e dos dados do jogo e, se o jogador quiser, a ficha do personagem ativo e uma imagem anexada. Nenhum nome de usuário ou ID do Discord é enviado.

Cada provedor tem a própria política de uso de dados; confira a do provedor escolhido.

## Google (Gemini)

1. Entre em [Google AI Studio](https://aistudio.google.com/) com uma conta Google e crie uma chave de API.
2. No Discord: `/configurar ia provedor:Google (Gemini) chave:<sua chave>`.

Modelo padrão: `gemini-3.8-flash`. Para outro, informe em `modelo`. O Google costuma oferecer uma cota gratuita com limites de uso; confira os limites e preços atuais no AI Studio.

## Anthropic (Claude)

1. Entre no [Console da Anthropic](https://console.anthropic.com/), adicione créditos e crie uma chave de API.
2. No Discord: `/configurar ia provedor:Anthropic (Claude) chave:<sua chave>`.

Modelo padrão: `claude-opus-5-5`, o mais capaz. Para gastar menos, use `modelo:claude-haiku-5-5`.

| Modelo             | Entrada (por milhão de tokens) | Saída (por milhão de tokens) | Uma pergunta típica* |
| ------------------ | ------------------------------ | ---------------------------- | -------------------- |
| `claude-opus-5-5`  | US$ 4                          | US$ 20                       | cerca de US$ 0,03    |
| `claude-haiku-5-5` | US$ 0,10                       | US$ 0,50                     | menos de US$ 0,001   |

\* Cerca de 4 mil tokens de entrada (regras, ficha e histórico) e 600 de saída. Preços de tabela em dezembro de 2026; confira os atuais no site da Anthropic.

## Azure OpenAI / Foundry

1. No portal da Azure, crie um recurso **Azure OpenAI** (ou um projeto do **Foundry**) e faça o deploy de um modelo de chat.
2. Copie a **chave**, o **endpoint** (`https://<recurso>.openai.azure.com`) e o **nome do deployment**.
3. No Discord: `/configurar ia provedor:Azure OpenAI / Foundry chave:<chave> endpoint:<endpoint> modelo:<deployment>`.

O bot só aceita endpoints da própria Azure, para a chave nunca ser enviada a outro endereço. O preço depende do modelo escolhido no deploy.

## Limites do Oráculo

Para a conta não fugir do controle, o bot impõe:

- 20 segundos de espera entre perguntas de uma mesma pessoa;
- um teto diário de perguntas por servidor;
- respostas curtas, pensadas para caber numa mensagem do Discord.
