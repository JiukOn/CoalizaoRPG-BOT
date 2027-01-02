# Guia do jogador

Tudo no bot é feito com slash commands: digite `/` no Discord e escolha o comando. As respostas que só interessam a você aparecem só para você.

## 1. Tenha um personagem

Você pode entrar com um personagem que já existe na planilha ou criar um novo.

- **Já tenho ficha:** peça ao mestre o **código de acesso** do seu personagem. Use `/personagem entrar`: abre um formulário onde você digita o nome do personagem e o código. Pronto, sua conta do Discord fica ligada à ficha.
  - Até **2 contas** podem usar a mesma ficha (por exemplo, se você tiver uma conta nova). Se as duas vagas estiverem ocupadas, o bot pergunta qual conta sai, e ela é avisada.
  - Mudou de conta? Entre com o mesmo código (ou a sua senha) pela conta nova. `/personagem sair` desliga uma conta da ficha.
  - **Senha própria:** depois de entrar, use `/personagem senha` para trocar o código por uma senha sua: de 6 a 64 caracteres, com pelo menos uma letra, um número e um caractere especial (como `! @ # $ %`). Não pode conter o nome do personagem nem ser óbvia como `Senha1!`. A senha diferencia maiúsculas de minúsculas. Quem mais estiver ligado à ficha é avisado da troca.
  - O nome da ficha e esse código (ou a sua senha) também são o usuário e a senha da mesa do VTT. Com `/mesa entrar`, o link já abre com o seu personagem, sem digitar nada.
  - Os formulários do Discord mostram o que você digita; não preencha com alguém olhando a tela.
  - Errou 5 vezes? Espere 15 minutos. Se um personagem recebe muitas tentativas erradas (20 em 1 hora), o login dele trava por um tempo.
  - Esqueceu a senha? Peça ao mestre um código novo.
  - Sem código, ainda dá para usar `/personagem pedir` e esperar o mestre aprovar.
- **Quero criar:** use `/ficha criar`. Você escolhe nome, idade, espécie, classe, aura, personalidade e distribui **25 pontos** de atributo (no máximo 5 em cada um). O bot copia a aba modelo da planilha e preenche para você. As opções estão em [Opções de criação](/referencia/criacao).

Pode ter mais de um personagem. `/personagem meus` lista os seus e `/personagem trocar` escolhe qual está ativo.

## 2. Consulte e edite a ficha

| Comando               | Para quê                                                                            |
| --------------------- | ----------------------------------------------------------------------------------- |
| `/ficha ver`          | Mostra a sua ficha em páginas. Só você vê, a menos que desligue `privado`           |
| `/ficha editar`       | Muda os campos do jogador: apelido, altura, aniversário, frase de efeito e história |
| `/guilda`             | Mostra a guilda e os membros                                                        |
| `/inventario usar`    | Gasta ou descarta um item                                                           |
| `/inventario equipar` | Passa um item do inventário para uma parte do corpo                                 |
| `/inventario guardar` | Tira o item do corpo e devolve ao inventário                                        |

Atributos, XP, nível, dinheiro, itens novos e os demais campos são do mestre: peça a ele quando algo mudar. Equipar um item não muda os atributos sozinho.

## 3. Role os dados

| Comando              | Para quê                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `/rolar`             | Rolagem livre, como `2d6+3` ou `1d8+1d4+2`                                                                        |
| `/teste`             | Teste de atributo com o seu bônus, contra a dificuldade que o mestre pedir                                        |
| `/investigar`        | Teste de investigação, com o nível de informação obtido                                                           |
| `/furtividade`       | Teste de furtividade contra quem observa ou contra uma dificuldade                                                |
| `/atacar`            | Ataque contra um alvo: os dois rolam 1d20 e o maior total vence. Em `combatente`, escolha quem está na iniciativa |
| `/descansar`         | Rola o descanso e diz o que o personagem recupera                                                                 |
| `/iniciativa entrar` | Entra na ordem de combate (d20 + DEX), como o botão **Entrar**                                                    |

Quando o mestre pede um teste com `/mestre teste`, aparece um botão **Rolar** no canal: clique, e o bot usa a sua ficha.

Cada jogador vê só as próprias fichas. O mestre vê todas.

## 4. Pergunte ao Oráculo

`/oraculo perguntar` responde dúvidas sobre regras, o mundo e o seu personagem. Por padrão ele recebe a sua ficha ativa junto, para sugerir habilidades, itens ou onde pôr pontos. Você pode anexar uma imagem.

- Ele lembra das suas últimas 10 perguntas e respostas por até 24 horas, então dá para continuar o assunto ("e o Ravi?", "e depois?"). `/oraculo memoria` mostra o que ele lembra e `/oraculo esquecer` apaga tudo.
- Sobre outros personagens, ele conta o que já foi descoberto na história, mas nada da ficha deles.
- Ele só usa o que está nas regras e nos dados do jogo. Se não souber, diz que não sabe.
- **O mestre tem a palavra final.** O Oráculo sugere; quem decide é a mesa.

Saiba mais em [Oráculo e chaves de IA](/ia).
