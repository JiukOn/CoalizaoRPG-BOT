# Política de privacidade

Última atualização: dezembro de 2026.

O bot Coalizão é um projeto de fãs, sem fins lucrativos, mantido no [GitHub](https://github.com/JiukOn/CoalizaoRPG-BOT). Esta página explica quais dados ele guarda e por quê.

## O que o bot lê

- **Comandos que você usa**, com as opções que preencher. O bot não lê as mensagens comuns do servidor (não pede a permissão de conteúdo de mensagens).
- **IDs do Discord** do servidor, do canal, dos cargos e o seu ID de usuário, para saber quem pode fazer o quê.
- **A planilha de fichas** configurada pelo servidor, no Google Sheets.

## O que o bot guarda

| Dado                                                                                                                      | Para quê                                     | Por quanto tempo                     |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------ |
| Configuração do servidor (planilha, cargos, canais do Oráculo e de avisos)                                                | Funcionar no seu servidor                    | Enquanto o servidor usar o bot       |
| Vínculo entre seu ID e o nome do personagem                                                                               | Saber qual ficha é sua                       | Até você sair ou o mestre remover    |
| Código ou senha da ficha (só um resumo irreversível, nunca o texto)                                                       | Conferir o login com `/personagem entrar`    | Até o mestre gerar outro ou revogar  |
| Cópia desse resumo, no computador do mestre, de quem entrou no VTT com senha                                              | Deixar entrar quando o bot está desligado    | 30 dias depois da última entrada     |
| Tentativas erradas de login (seu ID ou, no VTT, um código no lugar do seu endereço de internet, o personagem e o horário) | Bloquear quem tenta adivinhar senhas         | 1 hora                               |
| Personagem que o mestre assumiu                                                                                           | `/mestre assumir`                            | Até o prazo escolhido (máximo 12 h)  |
| Testes pedidos pelo mestre e quem já rolou                                                                                | Cada um rolar uma vez                        | 2 dias                               |
| Ordem de iniciativa do canal                                                                                              | Controlar o combate                          | Até 2 dias depois do último uso      |
| Conversa com o Oráculo (texto das perguntas e respostas)                                                                  | Dar contexto às próximas perguntas           | 24 horas, ou até `/oraculo esquecer` |
| Registro de alterações (quem mudou qual campo da ficha ou da configuração)                                                | Histórico para o mestre (`/ficha historico`) | 1 ano                                |
| Chaves de IA de cada pessoa, cifradas                                                                                     | Usar o Oráculo com a chave de quem pergunta  | Até a própria pessoa remover         |
| Logs técnicos do servidor do bot                                                                                          | Corrigir erros                               | Algumas semanas                      |

As fichas em si ficam na planilha do Google da sua mesa, não no bot. Tudo fica separado por servidor: um servidor nunca vê dados de outro. A exceção são as chaves de IA, que são da pessoa e não do servidor: valem para ela em qualquer servidor do bot, e só ela as usa.

## Com quem os dados são compartilhados

- **Google:** o bot lê e escreve na planilha que o servidor configurou.
- **Provedor de IA escolhido por quem pergunta** (Google, Anthropic ou Microsoft Azure), só quando essa pessoa usa o Oráculo. Veja o que é enviado em [Oráculo e chaves de IA](/ia#o-que-vai-para-o-provedor).
- **Microsoft Azure:** hospeda o servidor e o banco do bot.

Nada é vendido nem usado para publicidade.

## Apagar dados

- `/oraculo esquecer` apaga a sua conversa com o Oráculo na hora.
- O mestre pode desfazer o seu vínculo com `/vinculo remover`.
- Cada pessoa remove as próprias chaves de IA com `/ia remover`. Ninguém mais tem acesso a elas.
- Para apagar todos os dados de um servidor ou os seus, [abra uma issue no GitHub](https://github.com/JiukOn/CoalizaoRPG-BOT/issues) informando o ID do servidor (sem colocar dados pessoais na issue). O pedido é atendido em até 30 dias.

## Mudanças

Mudanças nesta política aparecem nesta página e no histórico do repositório.
