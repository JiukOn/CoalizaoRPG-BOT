import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  InteractionContextType,
  SlashCommandBuilder,
  type EmbedBuilder,
} from 'discord.js';
import { MAXIMO_POR_ATRIBUTO, PONTOS_INICIAIS } from '../../core/criacao.ts';
import { MAX_CONTAS_POR_FICHA } from '../../storage/vinculos.ts';
import { EFEMERO, SEP, type Comando } from '../comando.ts';
import { COR, embed } from '../visual.ts';

/**
 * `/ajuda`: um guia de verdade, dividido por assunto. Cada página explica como as coisas
 * funcionam (regras, passos, limites) e os botões levam de um assunto a outro.
 */

export const ASSUNTOS = [
  'inicio',
  'testes',
  'fichas',
  'combate',
  'regras',
  'consulta',
  'oraculo',
  'mestre',
  'admin',
] as const;
export type Assunto = (typeof ASSUNTOS)[number];

interface Pagina {
  botao: string;
  emoji: string;
  titulo: string;
  descricao: string;
  campos: { nome: string; valor: string }[];
}

export const PAGINAS_AJUDA: Record<Assunto, Pagina> = {
  inicio: {
    botao: 'Começo',
    emoji: '🧭',
    titulo: 'Guia do bot Coalizão',
    descricao:
      'O bot cuida das fichas, dos dados e das consultas da mesa. Tudo funciona por comandos de barra: digite `/` no chat e escolha o comando. Use os botões abaixo para ler sobre cada assunto.',
    campos: [
      {
        nome: '🎒 Primeiros passos do jogador',
        valor: [
          '**1.** Peça ao mestre o código de acesso do seu personagem.',
          '**2.** Use `/personagem entrar` e preencha o nome da ficha e o código.',
          '**3.** Confira sua ficha com `/ficha ver`.',
          '**4.** Quando o mestre pedir um teste, use `/teste` com o atributo e a dificuldade.',
          '**5.** Para usar o Oráculo, cadastre a sua própria chave de IA com `/ia chave`.',
          '',
          'Ainda não tem personagem? Crie um com `/ficha criar` ou peça uma ficha que já existe com `/personagem pedir`.',
        ].join('\n'),
      },
      {
        nome: '🗺️ Entrar na mesa virtual',
        valor:
          '`/mesa ver` mostra as mesas do VTT que estão abertas. `/mesa entrar` manda um link só seu, que já abre com o seu personagem, sem senha. Se abrir a mesa por outro link, entre com o mesmo nome e a mesma senha de `/personagem entrar`.\nLá dentro, o chat aceita `/oraculo`, `/ficha`, `/item`, `/habilidade`, `/efeito`, `/lista` e `/ia`. Só você vê a resposta; para mostrar à mesa, escreva `/oraculo todos` e a pergunta.',
      },
      {
        nome: '🛡️ Primeiros passos do mestre',
        valor: [
          '**1.** Um administrador conecta a planilha com `/configurar planilha`.',
          '**2.** Gere o código de cada ficha com `/vinculo codigo` e entregue em particular.',
          '**3.** O Oráculo usa a chave de IA de quem pergunta: cada um, mestre incluído, cadastra a sua com `/ia chave`.',
        ].join('\n'),
      },
      {
        nome: '📌 Onde achar cada coisa',
        valor: [
          '🎲 **Testes:** rolagens, testes de atributo, investigação e furtividade',
          '📜 **Fichas:** ver, editar, criar e trocar de personagem',
          '⚔️ **Combate:** iniciativa, ataque, dano e esquiva',
          '🧾 **Regras:** movimento, descanso, carga, durabilidade, aura e pontos especiais',
          '📚 **Consulta:** itens, habilidades, efeitos e listas',
          '🔮 **Oráculo:** perguntas sobre regras e história',
          '🛡️ **Mestre** e ⚙️ **Admin:** ferramentas de quem conduz a mesa',
        ].join('\n'),
      },
    ],
  },

  testes: {
    botao: 'Testes',
    emoji: '🎲',
    titulo: 'Dados e testes',
    descricao:
      'Num teste, você rola **1d20 e soma o bônus do atributo**. Se o total **igualar ou superar** a dificuldade dada pelo mestre, a ação dá certo. O bônus vem da ficha: é 1 a cada 5 pontos finais do atributo.',
    campos: [
      {
        nome: 'O dado natural',
        valor: [
          'O número que saiu no d20, antes do bônus, também conta:',
          '**20, Crítico:** sucesso extraordinário, sempre dá certo.',
          '**13 a 19, Bom:** sucesso competente.',
          '**10 a 12, Normal:** sucesso com pequenas imperfeições.',
          '**2 a 9, Ruim:** fracasso claro ou sucesso com custo.',
          '**1, Desastre:** sempre falha, com consequências graves.',
        ].join('\n'),
      },
      {
        nome: 'Vantagem e desvantagem',
        valor:
          'Com vantagem, o bot rola 2d20 e fica com o maior. Com desvantagem, fica com o menor. Se o teste pede número baixo, como nas auras, o pior dado é o mais alto. Escolha no campo `modo` de qualquer teste. O campo `modificador` soma bônus ou penalidades de itens, habilidades e condições.',
      },
      {
        nome: 'Comandos',
        valor: [
          '`/teste`: atributo contra uma dificuldade.',
          '`/investigar`: busca de pistas com Inteligência, Precisão, Carisma ou Resiliência. Dificuldade 8 é fácil, 12 comum, 16 complexa e 18 ou mais é oculta. Dados baixos podem trazer complicações, mesmo quando você acha algo.',
          '`/furtividade`: você contra quem observa (campo `observador`) ou contra a dificuldade do mestre (campo `dificuldade`). Contra alguém, Destreza enfrenta Precisão, Carisma enfrenta Inteligência e Precisão enfrenta Destreza. É preciso **superar** o observador; empate favorece quem vigia.',
          '`/rolar`: qualquer rolagem livre, como `3d6`, `2d8+3` ou `1d8+1d4+2`.',
        ].join('\n'),
      },
      {
        nome: 'Dica',
        valor:
          'Os testes usam a ficha do seu personagem ativo. Para um NPC ou um teste avulso, preencha o campo `bônus` e a ficha é ignorada.',
      },
    ],
  },

  fichas: {
    botao: 'Fichas',
    emoji: '📜',
    titulo: 'Fichas e personagens',
    descricao:
      'As fichas ficam numa planilha do Google, uma aba por personagem. O bot lê e escreve nela, então o que muda aqui aparece lá e vice versa.',
    campos: [
      {
        nome: 'Entrar e trocar de personagem',
        valor: [
          '`/personagem entrar`: entra com o código do mestre ou com a sua senha.',
          '`/personagem meus`: mostra seus personagens; a estrela marca o ativo.',
          '`/personagem trocar`: escolhe com qual você joga agora.',
          '`/personagem senha`: cria uma senha sua para entrar da próxima vez.',
          '`/personagem sair`: desliga sua conta de um personagem.',
          `Cada ficha aceita até ${MAX_CONTAS_POR_FICHA} contas do Discord.`,
        ].join('\n'),
      },
      {
        nome: 'Ver e editar',
        valor: [
          '`/ficha ver`: mostra a sua ficha com botões para Resumo, Atributos, Equipamento, Inventário e Habilidades. Só você vê; para mostrar à mesa, desligue o campo `privado`.',
          '`/ficha editar`: o jogador muda os campos pessoais (apelido, altura, aniversário, frase de efeito e história). Os outros campos são do mestre.',
          '`/guilda`: membros e inventário da guilda.',
        ].join('\n'),
      },
      {
        nome: 'Itens',
        valor: [
          '`/inventario usar`: gasta ou descarta um item.',
          '`/inventario equipar`: passa um item do inventário para uma parte do corpo.',
          '`/inventario guardar`: tira o item do corpo e devolve ao inventário.',
          'Só o mestre põe itens novos. Se um equipamento muda atributos, ele ajusta a ficha.',
        ].join('\n'),
      },
      {
        nome: 'Criar um personagem',
        valor: [
          `\`/ficha criar\` monta a ficha a partir das opções iniciais. Distribua exatamente **${PONTOS_INICIAIS} pontos** entre os oito atributos, de 0 a ${MAXIMO_POR_ATRIBUTO} em cada.`,
          'Para um híbrido, escreva duas espécies separadas por barra.',
          'A ficha criada por um jogador vira um pedido, e o mestre aprova antes de ela ser sua. Cada jogador cria até 2 fichas a cada 24 horas.',
        ].join('\n'),
      },
    ],
  },

  combate: {
    botao: 'Combate',
    emoji: '⚔️',
    titulo: 'Combate e iniciativa',
    descricao:
      'No início de um confronto, todos rolam iniciativa: **1d20 mais o bônus de Destreza**. A ordem vai do maior resultado para o menor; no empate, vence o maior bônus. Cada canal tem a sua própria ordem.',
    campos: [
      {
        nome: 'Para os jogadores',
        valor: [
          '`/iniciativa entrar`: rola a iniciativa do seu personagem e entra na ordem. O botão Entrar faz o mesmo.',
          '`/iniciativa ver`: mostra a ordem, os efeitos ativos e de quem é a vez (marcado com ▶️). Quando chega a sua, o bot chama você.',
        ].join('\n'),
      },
      {
        nome: 'Para o mestre',
        valor: [
          '`/iniciativa iniciar`: abre o combate, já com os inimigos se quiser.',
          '`/iniciativa adicionar`: coloca mais participantes.',
          '`/iniciativa inimigo`: coloca um inimigo com defesa e vida que só você vê.',
          '`/iniciativa dano` e `/iniciativa cura`: anotam o dano, já descontando a defesa.',
          '`/iniciativa efeito`: põe um efeito e conta os turnos até ele acabar.',
          '`/iniciativa ver` com `detalhes`: a vida e a defesa dos inimigos, só para você.',
          '`/iniciativa proximo`: passa a vez e chama o próximo, como o botão Passar a vez; ao fim da ordem, começa uma nova rodada.',
          '`/iniciativa remover`: tira alguém da ordem.',
          '`/iniciativa encerrar`: termina e resume como cada um saiu. As fichas não mudam.\nCom a mesa do VTT aberta neste canal, o combate é o mesmo nos dois: os inimigos vêm do mapa, o dano desconta da vida e os efeitos agem a cada turno.',
        ].join('\n'),
      },
      {
        nome: 'Como escrever os inimigos',
        valor:
          'Separe por vírgula e ponha o bônus depois do nome: `Lobo +2, Goblin +1, Orc`. Sem número, o bônus é zero.',
      },
      {
        nome: 'No seu turno',
        valor:
          'Você tem uma ação principal (atacar, usar habilidade ativa), uma ação cognitiva (analisar, procurar, manter foco) e uma ação de movimento. Algumas habilidades dão ações a mais.',
      },
      {
        nome: 'Ataque e esquiva',
        valor: [
          '`/atacar`: você e o alvo rolam 1d20 mais o bônus, e o ataque acerta se o seu total for maior. No campo `combatente`, escolha um alvo da iniciativa e o bônus dele fica escondido.',
          '**Corpo a corpo:** Força contra Força.',
          '**À distância, ou lâmina cortante com precisão:** Precisão contra Força.',
          '**Habilidade energética:** Energia contra Resiliência.',
          '**Esquiva:** o alvo pode trocar a defesa por Destreza. Em ataque de área, antes ele faz um teste de movimentação curta para ver se consegue sair.',
        ].join('\n'),
      },
      {
        nome: 'Dano e defesa',
        valor:
          'Acertou? Role o dano da arma ou habilidade e some os bônus. Desarmado, o dano é 1d4 mais metade do bônus de Força, arredondada para baixo. O alvo reduz o dano em até o bônus dele de Força (físico) ou Resiliência (energético).',
      },
    ],
  },

  regras: {
    botao: 'Regras',
    emoji: '🧾',
    titulo: 'Regras do dia a dia',
    descricao:
      'O que acontece fora dos ataques. Os seus limites de carga, movimento e aura já aparecem calculados em `/ficha ver`, na página Atributos.',
    campos: [
      {
        nome: 'Movimento',
        valor: [
          'Role **1d4**. O 1 é o pior resultado e o 4 é o melhor; no 2 e no 3, o mestre decide.',
          '**Por turno:** de 4 metros até 4 vezes o bônus de Destreza, em metros.',
          '**Por dia de viagem:** de 1 km até o bônus de Destreza, em quilômetros.',
          '**Em grupo:** o 4 usa a maior Destreza do grupo e o 1 usa a menor.',
        ].join('\n'),
      },
      {
        nome: 'Descanso (1d20)',
        valor: [
          '`/descansar` rola o dado e mostra o resultado.',
          'Recupera só os valores negativos que não vêm dos seus próprios itens e habilidades.',
          '**1:** perde 1 de RES temporariamente, não recupera nada e sofre um efeito adverso.',
          '**2 a 9:** recupera até 1 ponto de VIT e ENR. Até 4 horas.',
          '**10 a 12:** recupera até 1 ponto em todos os atributos. Até 6 horas.',
          '**13 a 19:** corta os negativos pela metade, com teste para efeitos psicológicos e doenças. Até 8 horas.',
          '**20:** recupera tudo, remove um efeito psicológico sem teste e permite o teste de cura de doenças.',
        ].join('\n'),
      },
      {
        nome: 'Carga e durabilidade',
        valor: [
          '**Carga:** 50 kg mais 20 kg por bônus de Força, se a mesa usar pesos. Item leve conta 5 kg, médio 10 kg e pesado 20 kg.',
          '**Durabilidade:** um Desastre ao usar o item tira 1d4 da durabilidade dele. Um Crítico de quem ataca pode fazer o mesmo com a sua vestimenta ou escudo.',
        ].join('\n'),
      },
      {
        nome: 'Aura',
        valor:
          'Ativar por vontade própria custa 1d4 de XP. Dura 2 turnos, alcança 6 metros mais o seu nível e afeta todos por perto, inclusive aliados. Se ela se ativar sozinha, tirar mais de 12 no d20 evita complicações.',
      },
      {
        nome: 'XP e frase de efeito',
        valor: [
          '**XP:** para subir de nível você precisa de 20 vezes o nível atual: 20 no nível 1, 40 no 2, 60 no 3 e assim por diante.',
          '**Frase de efeito:** o mestre avalia a interpretação. Em geral, ela dá 1 ponto no valor final de um atributo, no turno logo depois de ser dita.',
        ].join('\n'),
      },
      {
        nome: 'Pontos especiais',
        valor: [
          '**Estilo:** vem de boa interpretação e dá vantagem a outra pessoa, nunca a você. Pode se perder no fim do arco.',
          '**Criatividade:** vem de soluções criativas e dá desvantagem a um alvo. Pode se perder no fim da próxima batalha.',
          'Você só guarda um de cada por vez.',
        ].join('\n'),
      },
    ],
  },

  consulta: {
    botao: 'Consulta',
    emoji: '📚',
    titulo: 'Consultas',
    descricao:
      'Todo o material do jogo pode ser consultado direto no Discord. Comece a digitar o nome e escolha uma das sugestões do campo.',
    campos: [
      {
        nome: 'Comandos',
        valor: [
          '`/item`: dano, defesa, custo, requisitos e efeitos de um item. Aceita o nome ou o número, como `#12`.',
          '`/habilidade`: o que a habilidade faz, peculiaridades e requisitos.',
          '`/efeito`: condições, doenças, maldições e outros efeitos.',
          '`/lista`: lista auras, personalidades, espécies, classes, efeitos, habilidades ou itens. Preencha o campo `nome` para ver os detalhes de um deles.',
        ].join('\n'),
      },
      {
        nome: 'Dica',
        valor:
          'Na página de Habilidades da sua ficha aparece o tipo de cada uma. Para ler a descrição completa, use `/habilidade` com o nome.',
      },
    ],
  },

  oraculo: {
    botao: 'Oráculo',
    emoji: '🔮',
    titulo: 'O Oráculo do Planejamento',
    descricao:
      'O Oráculo responde perguntas sobre as **regras atuais** e a **história que os jogadores já viveram**. Ele não inventa regras nem conta segredos da campanha. Em caso de dúvida, a palavra final é sempre do mestre.',
    campos: [
      {
        nome: 'Como perguntar',
        valor: [
          '`/oraculo perguntar`: escreva a pergunta. Por padrão, a ficha do seu personagem ativo vai junto, para respostas sobre você; desligue no campo `ficha` se não quiser.',
          'Dá para anexar uma imagem (PNG, JPG, WEBP ou GIF até 4 MB) e marcar `privado` para só você ver a resposta.',
        ].join('\n'),
      },
      {
        nome: 'Sua chave de IA',
        valor: [
          'Cada pessoa usa a própria chave, e ela vale em todo servidor do bot. Ninguém mais vê, usa ou apaga a sua chave, nem o mestre.',
          '`/ia chave`: cadastra a chave do Gemini, Claude ou Azure. Ela é testada na hora e guardada cifrada. A do Gemini é grátis em aistudio.google.com.',
          '`/ia modelo` e `/ia preferido`: escolhem o modelo e qual provedor vem primeiro. Se nada for escolhido, o bot decide.',
          '`/ia ver` e `/ia remover`: conferem e apagam as suas chaves.',
        ].join('\n'),
      },
      {
        nome: 'Memória',
        valor:
          'O Oráculo lembra das suas últimas 10 perguntas e respostas por até 24 horas, então dá para continuar o assunto, como "e o Ravi?" ou "e depois disso?". `/oraculo memoria` mostra o que ele lembra e `/oraculo esquecer` apaga tudo.',
      },
      {
        nome: 'Limites',
        valor:
          'Cada pessoa espera alguns segundos entre uma pergunta e outra e tem um limite de perguntas por dia. Se o Oráculo não responder, a mensagem de erro explica o motivo.',
      },
    ],
  },

  mestre: {
    botao: 'Mestre',
    emoji: '🛡️',
    titulo: 'Ferramentas do mestre',
    descricao:
      'É mestre quem pode gerenciar o servidor ou tem o cargo de mestre definido em `/configurar cargos`.',
    campos: [
      {
        nome: 'Ligar jogadores às fichas',
        valor: [
          '`/vinculo codigo`: gera o código de acesso de uma ficha. Ele aparece uma vez só; entregue em particular. Gerar outro anula o anterior.',
          '`/vinculo senha`: define uma senha para a ficha no lugar do código.',
          '`/vinculo aprovar` e `/vinculo remover`: ligam ou desligam um jogador direto, e aprovam ou recusam pedidos.',
          '`/vinculo pendentes` e `/vinculo lista`: pedidos esperando e quem joga com quem.',
        ].join('\n'),
      },
      {
        nome: 'Fichas',
        valor: [
          '`/ficha ver`: o mestre abre qualquer ficha; cada jogador só vê as próprias.',
          '`/ficha editar`: o mestre pode mudar qualquer campo editável, em qualquer ficha.',
          '`/ficha atributo`: muda a tabela de atributos (múltiplo, base e ajustes). A planilha recalcula o valor final e o bônus.',
          '`/ficha historico`: as últimas mudanças feitas pelo bot, com quem fez cada uma.',
        ].join('\n'),
      },
      {
        nome: 'Itens, habilidades e recompensas',
        valor: [
          '`/mestre recompensa`: soma XP e dinheiro em até 10 personagens de uma vez e avisa quem já pode subir de nível.',
          '`/mestre habilidade`: dá ou tira uma habilidade.',
          '`/inventario adicionar`: põe um item no inventário de um personagem.',
        ].join('\n'),
      },
      {
        nome: 'Pedir um teste',
        valor:
          '`/mestre teste`: escolha o atributo e escreva a dificuldade, que fica escondida. O bot publica um botão e cada jogador rola uma vez, com o próprio personagem. Dá para pedir a uma pessoa só.',
      },
      {
        nome: 'Ligar o VTT ao Discord',
        valor:
          '`/mesa conectar`: dá um código para colar na aba Servidor do VTT, uma vez só. Depois, o bot encontra a mesa sozinho e publica as rolagens públicas no canal escolhido. Rolagens secretas ficam só no VTT. `/mesa desconectar` desfaz a ligação.\nQuando a sessão começa, o bot avisa no canal. No fim, publica quem jogou e o que você revelou. Em `/mesa resumo`, conte a história da sessão: ela vai para o canal, e o Oráculo passa a lembrar dela.\nCom a mesa aberta, o bot guarda cópias da campanha. `/mesa copias` mostra as datas e manda uma de volta ao VTT, se precisar.\nNa mesma aba do VTT, em **Fichas da planilha**, dá para ligar cada herói à ficha dele. O que muda de um lado aparece no outro, e as mudanças vindas do VTT entram em `/ficha historico`.',
      },
      {
        nome: 'Jogar como um personagem',
        valor:
          '`/mestre assumir` faz os testes, a ficha e o Oráculo usarem a ficha de um personagem por algumas horas (2 se não disser). O Oráculo responde como responderia ao jogador. `/mestre soltar` volta ao normal.',
      },
    ],
  },

  admin: {
    botao: 'Admin',
    emoji: '⚙️',
    titulo: 'Configuração do servidor',
    descricao:
      'Estes comandos são de quem tem a permissão **Gerenciar servidor**. Use `/configurar ver` para conferir tudo de uma vez.',
    campos: [
      {
        nome: 'Planilha e cargos',
        valor: [
          '`/configurar planilha`: cole o link da planilha de fichas. Antes, compartilhe a planilha como Editor com a conta de serviço que aparece em `/configurar ver`.',
          '`/configurar cargos`: define o cargo de mestre e o de jogador. Sem cargo de jogador, todos os membros podem jogar.',
          '`/configurar oraculo`: limita o Oráculo a um canal.',
          '`/configurar avisos`: canal que recebe os pedidos de personagem, com botões para aprovar e recusar. Sem canal, o aviso vai por privado ao dono do servidor.',
        ].join('\n'),
      },
      {
        nome: 'Chaves de IA',
        valor:
          'O servidor não tem chave de IA: cada pessoa usa a própria, cadastrada com `/ia chave` (veja o assunto Oráculo).',
      },
    ],
  },
};

export function paginaAjuda(assunto: Assunto): EmbedBuilder {
  const p = PAGINAS_AJUDA[assunto];
  const e = embed(`${p.emoji} ${p.titulo}`, COR.principal).setDescription(p.descricao);
  for (const c of p.campos) e.addFields({ name: c.nome, value: c.valor });
  return e.setFooter({ text: 'Só você vê esta mensagem. Use os botões para mudar de assunto.' });
}

export function botoesAjuda(atual: Assunto): ActionRowBuilder<ButtonBuilder>[] {
  const botao = (a: Assunto) =>
    new ButtonBuilder()
      .setCustomId(['ajuda', a].join(SEP))
      .setLabel(PAGINAS_AJUDA[a].botao)
      .setEmoji(PAGINAS_AJUDA[a].emoji)
      .setStyle(a === atual ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(a === atual);
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(ASSUNTOS.slice(0, 4).map(botao)),
    new ActionRowBuilder<ButtonBuilder>().addComponents(ASSUNTOS.slice(4).map(botao)),
  ];
}

function ehAssunto(valor: string | null | undefined): valor is Assunto {
  return (ASSUNTOS as readonly string[]).includes(valor ?? '');
}

export const ajudaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('ajuda')
    .setDescription('Guia do bot: como jogar, fazer testes, usar fichas e o Oráculo')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) =>
      o
        .setName('assunto')
        .setDescription('Abre direto num assunto')
        .addChoices(...ASSUNTOS.map((a) => ({ name: PAGINAS_AJUDA[a].titulo, value: a }))),
    )
    .toJSON(),

  async executar(i) {
    const escolhido = i.options.getString('assunto');
    const assunto = ehAssunto(escolhido) ? escolhido : 'inicio';
    await i.reply({
      embeds: [paginaAjuda(assunto)],
      components: botoesAjuda(assunto),
      ...EFEMERO,
    });
  },

  botoes: {
    prefixo: 'ajuda',
    async executar(i) {
      const assunto = i.customId.split(SEP)[1];
      if (!ehAssunto(assunto)) return;
      await i.update({ embeds: [paginaAjuda(assunto)], components: botoesAjuda(assunto) });
    },
  },
};
