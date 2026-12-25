# Oráculo e chaves de IA

O Oráculo usa a chave de IA **de quem pergunta** (o famoso "traga sua chave"). Cada pessoa, jogador ou mestre, cadastra a própria chave, escolhe o provedor, controla o próprio gasto e pode remover a chave quando quiser. Nenhuma chave é do servidor nem é compartilhada: ninguém mais vê, usa ou apaga a sua, nem o mestre ou os administradores. A chave vale em todos os servidores em que o bot estiver. As perguntas e respostas são as mesmas em qualquer provedor; só muda o modelo que responde.

## Uma, duas ou três chaves

Cada pessoa pode cadastrar uma chave de cada provedor: Google (Gemini), Anthropic (Claude) e Azure OpenAI / Foundry. Uma basta para o Oráculo funcionar. Com mais de uma, as outras viram **reserva**: se um provedor inteiro falhar (cota esgotada, fora do ar, chave recusada), a pergunta passa para o próximo sem ninguém precisar fazer nada.

Qualquer pessoa do servidor usa estes comandos, e as respostas são sempre privadas:

| Comando         | O que faz                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------ |
| `/ia chave`     | Adiciona ou troca a sua chave de um provedor. Opcional: `modelo` e `preferido`                   |
| `/ia modelo`    | Escolhe o modelo preferido de um provedor, entre os que a sua chave enxerga (vazio = automático) |
| `/ia preferido` | Qual dos seus provedores é tentado primeiro, ou **Automático**                                   |
| `/ia remover`   | Apaga a sua chave de um provedor, ou todas                                                       |
| `/ia ver`       | Mostra as suas chaves (só os 4 últimos caracteres), os modelos e a ordem de tentativa            |

**Ordem de tentativa.** Com um provedor preferido, ele vai primeiro. No automático, a ordem é Google, Anthropic e Azure: o Gemini Flash costuma ser o mais rápido e tem cota gratuita, o Claude Haiku vem em seguida, e o Azure depende de quais modelos o seu recurso tem. Em qualquer caso, um provedor que falhou há pouco vai para o fim da fila por um tempo (5 minutos a 1 hora, conforme o erro), para ninguém ficar esperando por quem está fora do ar.

## Como o bot guarda a chave

- A chave é **testada antes de ser salva**: uma chave errada nunca fica guardada.
- Ela fica **cifrada** (AES-256-GCM) no banco do bot e nunca aparece em mensagens ou logs. O bot só mostra os 4 últimos caracteres, para você saber qual está configurada.
- A chave é cifrada junto com o seu ID: mesmo dentro do banco, ela não serve para outra pessoa.
- `/ia remover` apaga a chave na hora.

## O que vai para o provedor

A cada pergunta o bot envia ao provedor: a pergunta, as últimas mensagens da conversa com o Oráculo, trechos relevantes das regras e dos dados do jogo e, se o jogador quiser, a ficha do personagem ativo e uma imagem anexada. Nenhum nome de usuário ou ID do Discord é enviado.

Cada provedor tem a própria política de uso de dados; confira a do provedor escolhido.

## Escolha automática do modelo

Você não precisa escolher um modelo. O bot lista os modelos que a sua chave pode usar e tenta primeiro os **leves e rápidos** (flash, lite, nano, mini, haiku), do mais novo para o mais antigo. Se um modelo estiver sobrecarregado, lento, sem cota ou fora do ar, o Oráculo passa para o próximo sem você perceber:

- cada tentativa tem **25 segundos**, e a pergunta inteira tem no máximo **90 segundos** e **5 tentativas**;
- se dois modelos da mesma geração (por exemplo, dois Gemini 3.x) falharem por excesso de procura, o bot pula para a geração seguinte;
- um modelo que falhou fica no fim da fila por 10 minutos (ou 6 horas, se ele não existir para a sua chave).

Se quiser um modelo específico, use `/ia modelo` (ou `modelo` ao cadastrar a chave): ele é tentado primeiro, e os outros continuam como reserva. Com mais de uma chave, cada provedor tem até 60 segundos e 3 tentativas, para sobrar tempo para os outros. Quando nada funciona, o Oráculo explica o motivo (chave recusada, cota esgotada, modelos sobrecarregados, demora, pergunta grande demais).

## Google (Gemini)

1. Entre em [Google AI Studio](https://aistudio.google.com/) com uma conta Google e crie uma chave de API.
2. No Discord: `/ia chave provedor:Google (Gemini) chave:<sua chave>`.

O bot escolhe sozinho entre os Gemini flash e lite mais novos. O Google costuma oferecer uma cota gratuita com limites de uso; confira os limites e preços atuais no AI Studio.

## Anthropic (Claude)

1. Entre no [Console da Anthropic](https://console.anthropic.com/), adicione créditos e crie uma chave de API.
2. No Discord: `/ia chave provedor:Anthropic (Claude) chave:<sua chave>`.

Na escolha automática o bot usa o Haiku, que é o mais rápido e barato. Para respostas mais elaboradas, use `/ia modelo provedor:Anthropic (Claude) modelo:claude-opus-5-5`.

| Modelo             | Entrada (por milhão de tokens) | Saída (por milhão de tokens) | Uma pergunta típica* |
| ------------------ | ------------------------------ | ---------------------------- | -------------------- |
| `claude-opus-5-5`  | US$ 4                          | US$ 20                       | cerca de US$ 0,03    |
| `claude-haiku-5-5` | US$ 0,10                       | US$ 0,50                     | menos de US$ 0,001   |

\* Cerca de 4 mil tokens de entrada (regras, ficha e histórico) e 600 de saída. Preços de tabela em dezembro de 2026; confira os atuais no site da Anthropic.

## Azure OpenAI / Foundry

1. No portal da Azure, crie um recurso **Azure OpenAI** (ou um projeto do **Foundry**) e faça o deploy de um modelo de chat.
2. Copie a **chave** e o **endpoint** (`https://<recurso>.openai.azure.com`).
3. No Discord: `/ia chave provedor:Azure OpenAI / Foundry chave:<chave> endpoint:<endpoint>`.

O bot lista os deployments do recurso e escolhe o mais leve. Se ele não conseguir listar (alguns projetos do Foundry), informe o nome do deployment em `modelo`.

O bot só aceita endpoints da própria Azure, para a chave nunca ser enviada a outro endereço. O preço depende do modelo escolhido no deploy.

## Limites do Oráculo

Para a conta não fugir do controle, o bot impõe:

- 20 segundos de espera entre perguntas de uma mesma pessoa;
- um teto diário de perguntas por pessoa;
- respostas do tamanho que a pergunta pede: curtas nas pontuais, mais longas nas de história.
