# VTT COALIZÃO

Mesa virtual para o RPG COALIZÃO (d20 e d4): mapa com névoa, fichas, combate, auras e um painel próprio para cada jogador no celular ou no computador.

## Como abrir a mesa

Você precisa do Node.js 22.18 ou mais novo. A versão LTS de [nodejs.org](https://nodejs.org) serve.

```bash
git clone https://github.com/JiukOn/CoalizaoRPG-BOT.git
cd CoalizaoRPG-BOT/vtt
npm ci
npm start
```

O navegador abre em `http://localhost:5173`. No Windows, `.\vtt start` faz o mesmo que `npm start`.

O VTT mora no mesmo repositório do bot. Todos os comandos e caminhos deste guia valem a partir da pasta `vtt`.

A campanha fica guardada no servidor, em `data/campanha.db`, e abre em qualquer navegador desse computador. Se o servidor cair, o navegador guarda as mudanças e as envia quando ele voltar. O servidor também faz uma cópia por dia em `data/copias`, e cada uma pode ser aberta em Campanha > Importar.

Para levar a campanha para outro computador, copie a pasta `data` com a mesa fechada ou use Campanha > Exportar campanha.

Depois de baixar uma atualização, rode `npm ci` antes de abrir a mesa.

### Quem usava o repositório VTT-Coalizao

1. Feche a mesa antiga.
2. Baixe este repositório e rode `npm ci` na pasta `vtt`, como acima, sem abrir a mesa ainda.
3. Copie a pasta `data` do VTT antigo para dentro da pasta `vtt`.
4. Abra com `npm start` no mesmo navegador de sempre e confira a campanha.
5. Guarde a pasta antiga até ter certeza de que está tudo certo.

### Jogar com quem está longe

Um servidor só atende a casa e a internet. Há três caminhos:

- **Link temporário:** clique em Convidar e em **Abrir para a internet**. O VTT cria um link da Cloudflare, sem conta, e os jogadores não instalam nada. O link muda a cada vez e deixa de valer quando você fecha a mesa. O botão só aparece no computador que roda o servidor. A Cloudflare não garante esse serviço o tempo todo, então vale ter a rede virtual como reserva.
- **Rede virtual:** todo mundo instala Tailscale, ZeroTier ou Hamachi e entra com o link do botão Convidar.
- **Hospedagem:** publique o repositório em um serviço que aceite Docker, com a raiz do repositório como contexto e `vtt/Dockerfile` como arquivo, defina `MASTER_PASSWORD` e guarde a pasta `/app/data` em um disco permanente. Depois abra o endereço do serviço, digite a senha em Servidor e mande o link do botão Convidar.

### Ligar ao Discord

1. No Discord, o mestre usa `/mesa conectar` com o nome da mesa. O bot responde em particular com um código.
2. No VTT, abra a mesa, vá em **Servidor**, cole o código em **Discord** e clique em **Ligar ao Discord**.

Os jogadores só entram com a mesa ligada ao Discord, porque o login é o mesmo de lá.

É uma vez só. A mesa passa a abrir para a internet sozinha quando você liga o VTT (dá para desmarcar), e o bot a encontra mesmo quando o link muda. As rolagens públicas aparecem no canal escolhido, e cada jogador entra com `/mesa entrar`, direto no próprio herói. Rolagens secretas e sussurros não saem do VTT.

A iniciativa é uma só: quando o combate começa no VTT ou com `/iniciativa iniciar`, o bot mostra a ordem no canal da mesa, chama quem está na vez e aceita passar a vez, dano, cura e efeitos. Tudo acontece na tela do Mestre, que precisa estar aberta. Inimigos escondidos aparecem como "Oculto", e a vida deles só o mestre vê.

Com o bot na mesa, o chat aceita `/oraculo`, `/ficha`, `/item`, `/habilidade`, `/efeito`, `/lista` e `/ia`. Só quem pediu vê a resposta. Para mostrar à mesa, escreva `todos` depois do comando, como em `/oraculo todos Quem fundou a guilda?`; nesse caso a ficha e o conteúdo secreto do Mestre não vão junto. O Oráculo usa a chave de IA de quem pergunta, cadastrada no Discord com `/ia chave`, e por isso o jogador precisa ter entrado com `/mesa entrar`. O Mestre pergunta com a conta que usou `/mesa conectar`.

Ao digitar `/` no chat, aparecem os comandos e as opções de cada um. Setas escolhem, Tab ou Enter completam, Esc fecha. O botão **Oráculo** abre a pergunta sem precisar do comando.

### Como o jogador entra

- **Pelo Discord:** `/mesa entrar` manda um link pessoal, que abre direto no herói.
- **Por qualquer outro link ou QR code:** o jogador digita usuário e senha, os mesmos de `/personagem entrar`. O usuário é o nome da ficha. A senha é o código de `/vinculo codigo` ou a que ele criou com `/personagem senha`.

O jogador não vê a lista de heróis nem escolhe um. Quem decide é o Mestre: a ficha abre o herói ligado a ela em **Servidor > Fichas da planilha** ou, sem essa ligação, o herói de mesmo nome.

Recarregar a página não pede a senha de novo. Com o bot fora da mesa, só entra quem já entrou com a mesma senha nos últimos 30 dias: o servidor guarda um resumo dela em `data/logins.json`.

### Pedir um teste

Em **Dados**, na aba **Pedir teste**, o Mestre escolhe quem rola, o atributo, o motivo e a dificuldade. O jogador vê um botão para rolar, sem a dificuldade, e o Mestre vê quem passou. A rolagem é pública.

### Fichas da planilha

Com o bot na mesa, a aba **Servidor** mostra **Fichas da planilha**. Escolha o herói, a aba dele e clique em **Ligar ficha**. No começo, o VTT mostra o que está diferente, e você escolhe qual lado vale. A planilha não muda antes disso.

Depois, atributos, habilidades, inventário, equipamento, XP, dinheiro e textos vão de um lado para o outro sozinhos, em alguns segundos. Se o mesmo campo mudar nos dois lados, ou se mais de 15 campos mudarem de uma vez, o VTT pergunta antes. Vida atual, efeitos, posição no mapa e o item das costas ficam só no VTT. O valor removido da Vitalidade fica só na planilha.

A ligação fica em `data/discord.json`. Não compartilhe esse arquivo nem o código. Com o bot desligado, o VTT funciona normalmente.

### Se algo cair

- **Servidor:** o `npm start` abre a mesa de novo sozinho e mantém o link da internet.
- **Link da internet:** o VTT cria outro e avisa o Mestre, com um botão para copiar o endereço novo.
- **Jogador sem conexão:** a tela avisa e tenta voltar sozinha.
- **Mestre fora por um instante:** o que os jogadores fizeram espera por ele no servidor.

O motivo de cada queda fica em `logs/error`.

### Senha do Mestre

Sem senha, só o computador que roda o servidor pode entrar como Mestre. Para abrir o painel em outra máquina, ou para usar o Docker, defina a variável `MASTER_PASSWORD` antes de iniciar e digite a mesma senha na aba Servidor.

## Comandos

| Comando | O que faz |
| :--- | :--- |
| `npm start` | Prepara a tela, abre a mesa e o navegador |
| `npm run dev` | Para programar: a tela muda assim que um arquivo é salvo |
| `npm test` | Testa as regras e o servidor |
| `npm run test:e2e` | Abre o VTT em um navegador e testa a mesa de ponta a ponta |
| `npm run check` | Confere estilo, tipos, testes e build |

## Onde fica cada coisa

| Pasta | Conteúdo |
| :--- | :--- |
| `../compartilhado/` | Regras usadas também pelo bot |
| `src/rules/` | Regras do COALIZÃO em TypeScript, usadas na tela e no servidor |
| `src/content/` | Leitura do acervo pelas telas e pelo servidor |
| `src/server/` | Servidor da mesa: conexões, ações do jogador e campanha |
| `src/client/` | Telas do Mestre e do jogador, mapa, sons e estilos |
| `src/client/ui/` | Peças comuns das telas: janelas, ícones, dados |
| `public/` | Ícone da página e o que instala o VTT no celular |
| `database/infodata/` | Acervo em JSON: heróis, itens, habilidades, criaturas |
| `src/protocol/` | Formato do que a tela e o servidor trocam |
| `data/` | Campanha, cópias e histórico em SQLite, criados ao abrir a mesa e fora do Git |
| `tests/e2e/` | Testes no navegador. Os de regra ficam ao lado do código, em `.test.ts` |

O Ficha.txt vence qualquer divergência de regra.
