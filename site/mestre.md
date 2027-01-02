# Guia do mestre

O mestre é quem pode gerenciar o servidor ou tem o cargo de mestre configurado em `/configurar cargos`.

## Vínculos entre jogadores e personagens

| Comando              | Para quê                                                        |
| -------------------- | --------------------------------------------------------------- |
| `/vinculo codigo`    | Gera o código de acesso de uma ficha (ou revoga, com `revogar`) |
| `/vinculo senha`     | Define uma senha escolhida para um personagem (por formulário)  |
| `/vinculo pendentes` | Lista os pedidos de `/personagem pedir`                         |
| `/vinculo aprovar`   | Liga um jogador a uma ficha; aprova o pedido, se houver         |
| `/vinculo remover`   | Desfaz um vínculo ou recusa um pedido                           |
| `/vinculo lista`     | Mostra quem joga com qual personagem                            |

O jeito mais simples é o **código de acesso**: gere com `/vinculo codigo`, passe ao jogador em particular, e ele entra com `/personagem entrar`.

- O mesmo código vale na mesa do VTT: o jogador entra com o nome da ficha e o código, e cai no herói dela. Ele não escolhe herói.
- O código aparece uma única vez. O bot guarda só um resumo cifrado dele, então nem quem tiver acesso ao banco consegue ler.
- Gerar outro código invalida o anterior (e qualquer senha), mas não desliga quem já entrou (para isso, `/vinculo remover`). É assim que se resolve um "esqueci a senha".
- O jogador ligado ao personagem pode trocar o código por uma senha dele com `/personagem senha` (6 a 64 caracteres, com letra, número e caractere especial). As outras contas ligadas são avisadas, e a troca fica no registro.
- Cada ficha aceita até **2 contas** do Discord ao mesmo tempo; um jogador pode ter vários personagens.
- Depois de 5 erros em 15 minutos, a conta fica bloqueada até a janela passar. Se um personagem receber 20 tentativas erradas em 1 hora (de qualquer conta), o login dele trava por uma hora e isso fica no registro (`vinculo.travado`).

Quando alguém pede um personagem, o mestre recebe um aviso. Com `/configurar avisos` ele vai para um canal, com botões para aprovar ou recusar; sem canal, vai por mensagem privada ao dono do servidor. O jogador também é avisado da resposta.

## Pedir um teste

`/mestre teste` publica um botão **Rolar** no canal. A dificuldade é escrita num formulário e fica escondida dos jogadores. Cada um rola uma vez, com o próprio personagem, e você pode pedir a uma pessoa só, com vantagem ou desvantagem. O pedido vale por 2 dias.

## Agir como um personagem

| Comando           | Para quê                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `/mestre assumir` | Por algumas horas (padrão 2, até 12), seus testes, `/ficha ver` e o Oráculo usam a ficha escolhida |
| `/mestre soltar`  | Volta a agir como você mesmo                                                                       |

Enquanto você está com um personagem assumido, o Oráculo responde como responderia ao jogador (sem o conteúdo secreto do mestre). Assumir e soltar ficam no registro do servidor.

## Fichas

| Comando                 | Para quê                                                                        |
| ----------------------- | ------------------------------------------------------------------------------- |
| `/ficha ver`            | Vê qualquer ficha (cada jogador só vê as próprias)                              |
| `/ficha editar`         | Edita os campos de qualquer ficha, inclusive XP, nível, dinheiro, aura e classe |
| `/ficha atributo`       | Muda o múltiplo, a base, o mais ou o menos de um atributo                       |
| `/mestre recompensa`    | Soma XP e dinheiro em até 10 personagens e avisa quem já pode subir de nível    |
| `/mestre habilidade`    | Dá ou tira uma habilidade                                                       |
| `/inventario adicionar` | Põe um item no inventário de um personagem                                      |
| `/ficha historico`      | Mostra quem mudou o quê e quando                                                |

O bot nunca escreve por cima de um espaço ocupado e, se a aba estiver fora do formato, recusa a mudança.

As fórmulas da planilha continuam valendo: o bot só escreve nas células de entrada.

## Combate

`/iniciativa iniciar` abre a ordem de combate no canal (já com os inimigos, se quiser), cada jogador entra com `/iniciativa entrar` e `/iniciativa adicionar` ou `remover` ajustam a lista. Até a primeira passagem de vez, começa quem tiver o maior resultado, mesmo que entre depois. `/iniciativa proximo` passa a vez, conta as rodadas e chama o jogador da vez. A mensagem da ordem também tem os botões **Entrar**, para os jogadores, e **Passar a vez**, só para o mestre.

| Comando                | Para quê                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `/iniciativa inimigo`  | Coloca um inimigo com defesa e vida que só você vê                                  |
| `/iniciativa dano`     | Anota o dano, já descontando a Força (físico) ou a Resiliência (energético) do alvo |
| `/iniciativa cura`     | Diminui o dano anotado                                                              |
| `/iniciativa efeito`   | Põe um efeito e conta os turnos; sem número, dura até você tirar                    |
| `/iniciativa ver`      | Com `detalhes`, mostra em particular a vida e a defesa dos inimigos                 |
| `/iniciativa encerrar` | Termina e resume o dano e os efeitos de cada jogador                                |

O dano e os efeitos ficam só no combate. O bot não muda a ficha: o que continuar valendo, você anota nela.

## Oráculo para o mestre

Quando o mestre pergunta ao Oráculo, ele também consulta as anotações secretas da campanha (segredos da história que os jogadores ainda não viram). Para jogadores esse conteúdo nunca é usado.

## Configuração

Só quem pode gerenciar o servidor usa `/configurar`:

| Subcomando             | Para quê                                                                  |
| ---------------------- | ------------------------------------------------------------------------- |
| `/configurar ver`      | Mostra a configuração atual                                               |
| `/configurar planilha` | Define a planilha de fichas                                               |
| `/configurar cargos`   | Define os cargos de mestre e de jogador                                   |
| `/configurar avisos`   | Canal dos avisos ao mestre                                                |
| `/configurar oraculo`  | Restringe o Oráculo a um canal                                            |
| `/ia`                  | Suas chaves de IA, modelo e provedor preferidos (cada pessoa tem as suas) |

Veja também [Instalar em um servidor](/instalar).
