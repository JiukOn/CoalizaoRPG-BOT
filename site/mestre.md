# Guia do mestre

O mestre é quem tem o cargo de mestre configurado em `/configurar cargos` ou, se nenhum foi configurado, quem pode gerenciar o servidor.

## Vínculos entre jogadores e personagens

| Comando              | Para quê                                                |
| -------------------- | ------------------------------------------------------- |
| `/vinculo pendentes` | Lista os pedidos de `/personagem pedir`                 |
| `/vinculo aprovar`   | Liga um jogador a uma ficha; aprova o pedido, se houver |
| `/vinculo remover`   | Desfaz um vínculo ou recusa um pedido                   |
| `/vinculo lista`     | Mostra quem joga com qual personagem                    |

Um personagem tem um dono só; um jogador pode ter vários personagens.

## Fichas

| Comando            | Para quê                                                                        |
| ------------------ | ------------------------------------------------------------------------------- |
| `/ficha ver`       | Vê qualquer ficha, não só as próprias                                           |
| `/ficha editar`    | Edita os campos de qualquer ficha, inclusive XP, nível, dinheiro, aura e classe |
| `/ficha atributo`  | Muda a base, o mais ou o menos de um atributo                                   |
| `/ficha historico` | Mostra quem mudou o quê e quando                                                |

As fórmulas da planilha continuam valendo: o bot só escreve nas células de entrada.

## Combate

`/iniciativa iniciar` abre a ordem de combate no canal (já com os inimigos, se quiser), cada jogador entra com `/iniciativa entrar` e `/iniciativa adicionar` ou `remover` ajustam a lista. `/iniciativa proximo` passa a vez e `/iniciativa encerrar` termina.

## Oráculo para o mestre

Quando o mestre pergunta ao Oráculo, ele também consulta as anotações secretas da campanha (bestiário e segredos da história). Para jogadores esse conteúdo nunca é usado.

## Configuração

Só quem pode gerenciar o servidor usa `/configurar`:

| Subcomando             | Para quê                                |
| ---------------------- | --------------------------------------- |
| `/configurar ver`      | Mostra a configuração atual             |
| `/configurar planilha` | Define a planilha de fichas             |
| `/configurar cargos`   | Define os cargos de mestre e de jogador |
| `/configurar oraculo`  | Restringe o Oráculo a um canal          |
| `/configurar ia`       | Define, troca ou remove a chave de IA   |

Veja também [Instalar em um servidor](/instalar).
