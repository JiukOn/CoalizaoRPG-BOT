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

A campanha fica guardada no servidor, em `data/campanha.db`, e abre em qualquer navegador desse computador. Se o servidor cair, o navegador guarda as mudanças e as envia quando ele voltar. O servidor também faz uma cópia por dia em `data/copias`, e cada uma pode ser aberta em Campanha > Importar.

Para levar a campanha para outro computador, copie a pasta `data` com a mesa fechada ou use Campanha > Exportar campanha.

Depois de baixar uma atualização, rode `npm install` antes de abrir a mesa.

### Jogar com quem está longe

Um servidor só atende a casa e a internet. Há três caminhos:

- **Link temporário:** clique em Convidar e em **Abrir para a internet**. O VTT cria um link da Cloudflare, sem conta, e os jogadores não instalam nada. O link muda a cada vez e deixa de valer quando você fecha a mesa. O botão só aparece no computador que roda o servidor. A Cloudflare não garante esse serviço o tempo todo, então vale ter a rede virtual como reserva.
- **Rede virtual:** todo mundo instala Tailscale, ZeroTier ou Hamachi e entra com o link do botão Convidar.
- **Hospedagem:** publique o projeto em um serviço que aceite Docker, defina `MASTER_PASSWORD` e guarde a pasta `/app/data` em um disco permanente. Depois abra o endereço do serviço, digite a senha em Servidor e mande o link do botão Convidar.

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
