import {
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type Attachment,
  type EmbedBuilder,
} from 'discord.js';
import type { Ficha } from '../../core/ficha.ts';
import { nomeModelo, type Imagem } from '../../oraculo/provedores/tipos.ts';
import { adiar, exigirJogador, responder, type Comando, personagemEmUso } from '../comando.ts';
import type { Acesso } from '../../oraculo/conhecimento.ts';
import { ErroUsuario } from '../erros.ts';
import type { Papel } from '../permissoes.ts';
import { donoDaMemoria, SEM_CHAVE } from '../../oraculo/index.ts';
import { ErroPlanilha } from '../../sheets/cliente.ts';
import { ehServidorPrincipal, type Servicos } from '../servicos.ts';
import { COR, cortar, embed, LIMITE } from '../visual.ts';

const TIPOS_IMAGEM = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_IMAGEM = 4 * 1024 * 1024;
const HOSTS_DISCORD = new Set(['cdn.discordapp.com', 'media.discordapp.net']);

/** Baixa o anexo só do CDN do Discord e só se for imagem pequena. */
export async function baixarImagem(
  anexo: Attachment,
  buscar: typeof fetch = fetch,
): Promise<Imagem> {
  const tipo = (anexo.contentType ?? '').split(';')[0]?.trim() ?? '';
  if (!TIPOS_IMAGEM.has(tipo)) throw new ErroUsuario('Anexe uma imagem PNG, JPG, WEBP ou GIF.');
  if (anexo.size > MAX_IMAGEM) throw new ErroUsuario('A imagem passa de 4 MB. Envie uma menor.');
  const url = new URL(anexo.url);
  if (url.protocol !== 'https:' || !HOSTS_DISCORD.has(url.hostname)) {
    throw new ErroUsuario('Não consegui ler esse anexo. Envie a imagem de novo.');
  }
  const res = await buscar(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new ErroUsuario('Não consegui baixar a imagem. Tente de novo.');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_IMAGEM) throw new ErroUsuario('A imagem passa de 4 MB. Envie uma menor.');
  return { tipo, base64: bytes.toString('base64') };
}

/** Parte de uma resposta: cabe numa descrição de embed, cortada entre parágrafos ou frases. */
const PEDACO = 3_900;
/** Uma mensagem do Discord aceita até 6000 caracteres somando todos os embeds. */
const POR_MENSAGEM = 5_600;

/** Divide uma resposta longa em pedaços sem quebrar parágrafos (nem frases, se der). */
export function partirResposta(texto: string, max = PEDACO): string[] {
  const pedacos: string[] = [];
  let atual = '';
  const fechar = () => {
    if (atual.trim()) pedacos.push(atual.trim());
    atual = '';
  };
  // Corta antes de linha em branco ou de um título em negrito.
  for (const paragrafo of texto.split(/\n(?=\s*\n)|\n(?=\*\*|#)/)) {
    if (atual.length + paragrafo.length + 1 <= max) {
      atual += `${paragrafo}\n`;
      continue;
    }
    fechar();
    if (paragrafo.length <= max) {
      atual = `${paragrafo}\n`;
      continue;
    }
    for (const linha of paragrafo.split('\n')) {
      if (atual.length + linha.length + 1 > max) fechar();
      if (linha.length <= max) {
        atual += `${linha}\n`;
        continue;
      }
      for (const frase of linha.split(/(?<=[.!?])\s+/)) {
        if (atual.length + frase.length + 1 > max) fechar();
        atual += `${cortar(frase, max)} `;
      }
      atual = `${atual.trimEnd()}\n`;
    }
  }
  fechar();
  return pedacos.length ? pedacos : [''];
}

/** Junta os pedaços em mensagens que respeitam o limite de 6000 caracteres do Discord. */
export function agruparEmMensagens(pedacos: string[], extra = 0): string[][] {
  const grupos: string[][] = [];
  let atual: string[] = [];
  let soma = extra;
  for (const p of pedacos) {
    if (atual.length && (soma + p.length > POR_MENSAGEM || atual.length === 10)) {
      grupos.push(atual);
      atual = [];
      soma = 0;
    }
    atual.push(p);
    soma += p.length;
  }
  if (atual.length) grupos.push(atual);
  return grupos;
}

function quando(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'agora há pouco';
  if (min < 60) return `há ${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  const h = Math.round(min / 60);
  return `há ${h} ${h === 1 ? 'hora' : 'horas'}`;
}

/**
 * O conteúdo secreto do mestre é da campanha do grupo: só o mestre do servidor principal o
 * recebe, e não enquanto age como um personagem. Em qualquer outro servidor, quem gerencia o
 * servidor é "mestre" para as fichas de lá, mas o Oráculo responde só com o conteúdo público.
 */
export function acessoOraculo(papel: Papel, assumido: boolean, servidorPrincipal: boolean): Acesso {
  return papel === 'mestre' && !assumido && servidorPrincipal ? 'mestre' : 'publico';
}

function embedsDaResposta(texto: string, pergunta: string, rodape: string, completa = true) {
  const pedacos = partirResposta(texto);
  const grupos = agruparEmMensagens(pedacos, pergunta.length + rodape.length + 60);
  const total = pedacos.length;
  let n = 0;
  return grupos.map((g, k) =>
    g.map((pedaco, j) => {
      n++;
      const e = embed(
        completa && total > 1
          ? `🔮 Oráculo do Planejamento (${n} de ${total})`
          : '🔮 Oráculo do Planejamento',
        COR.principal,
      ).setDescription(pedaco || '*O Oráculo ficou em silêncio.*');
      if (n === 1) e.addFields({ name: 'Pergunta', value: cortar(pergunta, LIMITE.campo) });
      const ultimo = completa ? n === total : k === 0 && j === g.length - 1;
      if (ultimo) e.setFooter({ text: rodape });
      return e;
    }),
  );
}

const INTERVALO_PREVIA_MS = 1_500;

export function criarPrevia(
  publicar: (texto: string) => Promise<unknown>,
  intervaloMs = INTERVALO_PREVIA_MS,
) {
  let pendente = '';
  let mostrado = '';
  let encerrada = false;
  let envio: Promise<void> | undefined;
  let relogio: ReturnType<typeof setTimeout> | undefined;

  const enviar = () => {
    if (encerrada || envio || relogio || !pendente.trim() || pendente === mostrado) return;
    mostrado = pendente;
    envio = publicar(mostrado)
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() => {
        envio = undefined;
        if (encerrada) return;
        relogio = setTimeout(() => {
          relogio = undefined;
          enviar();
        }, intervaloMs);
      });
  };

  return {
    mostrar(texto: string): void {
      pendente = texto;
      enviar();
    },
    async encerrar(): Promise<void> {
      encerrada = true;
      clearTimeout(relogio);
      await envio;
    },
  };
}

export function esquecerConversa(s: Servicos, guildId: string, usuarioId: string): string {
  for (const a of ['publico', 'mestre'] as const) {
    s.dados.memoria.esquecer(guildId, donoDaMemoria(usuarioId, a));
  }
  return 'O Oráculo esqueceu sua conversa. A próxima pergunta começa do zero.';
}

export function embedDaMemoria(
  s: Servicos,
  guildId: string,
  usuarioId: string,
  acesso: Acesso,
): EmbedBuilder {
  const m = s.dados.memoria;
  const perguntas = m
    .historico(guildId, donoDaMemoria(usuarioId, acesso))
    .filter((x) => x.papel === 'usuario');
  const agora = Date.now();
  const e = embed('🔮 Memória do Oráculo', COR.principal);
  if (!perguntas.length) {
    e.setDescription(
      'O Oráculo não lembra de nenhuma conversa sua agora. A próxima pergunta começa do zero.',
    );
  } else {
    e.setDescription(
      cortar(
        perguntas
          .map((p, k) => `**${k + 1}.** ${cortar(p.texto, 150)} *(${quando(agora - p.criadoEm)})*`)
          .join('\n'),
        LIMITE.descricao,
      ),
    );
    const primeira = perguntas[0]?.criadoEm ?? agora;
    const horas = Math.max(1, Math.round((primeira + m.validadeMs - agora) / 3_600_000));
    e.setFooter({
      text: `Ele guarda as últimas ${m.limite / 2} perguntas com as respostas, por até ${Math.round(m.validadeMs / 3_600_000)} horas. A mais antiga sai em cerca de ${horas} ${horas === 1 ? 'hora' : 'horas'}. Use /oraculo esquecer para apagar tudo.`,
    });
  }
  return e;
}

export function exigirPergunta(s: Servicos, guildId: string, usuarioId: string): void {
  if (!s.oraculo.disponivel) {
    throw new ErroUsuario('O Oráculo está desligado neste bot: falta a chave mestra.');
  }
  if (!s.oraculo.provedorDo(usuarioId)) throw new ErroUsuario(SEM_CHAVE);
  s.oraculo.verificarLimites(guildId, usuarioId);
}

export function rodapeDaResposta(
  r: { cortada: boolean; modelo: string },
  ficha: Ficha | undefined,
  semFicha: boolean,
): string {
  return `${ficha ? `Ficha de ${ficha.nome ?? ficha.aba} · ` : ''}${semFicha ? 'Sem a ficha, que não consegui abrir agora · ' : ''}${r.cortada ? 'Resposta cortada por tamanho · ' : ''}${nomeModelo(r.modelo)} · A palavra final é sempre do mestre`;
}

export const oraculoCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('oraculo')
    .setDescription('Consulta o Oráculo do Planejamento sobre regras, mundo e personagens')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((sc) =>
      sc
        .setName('perguntar')
        .setDescription('Faz uma pergunta ao Oráculo sobre regras, o mundo ou seu personagem')
        .addStringOption((o) =>
          o
            .setName('pergunta')
            .setDescription('O que você quer saber')
            .setRequired(true)
            .setMaxLength(1000),
        )
        .addBooleanOption((o) =>
          o
            .setName('ficha')
            .setDescription('Envia junto a ficha do seu personagem ativo (padrão: sim)'),
        )
        .addAttachmentOption((o) =>
          o
            .setName('imagem')
            .setDescription('Imagem para o Oráculo analisar (PNG, JPG, WEBP ou GIF de até 4 MB)'),
        )
        .addBooleanOption((o) =>
          o.setName('privado').setDescription('Mostra a resposta só para você (padrão: não)'),
        ),
    )
    .addSubcommand((sc) =>
      sc.setName('memoria').setDescription('Mostra o que o Oráculo lembra da sua conversa com ele'),
    )
    .addSubcommand((sc) =>
      sc.setName('esquecer').setDescription('Apaga a memória da sua conversa com o Oráculo'),
    )
    .toJSON(),

  async executar(i, s) {
    const papel = exigirJogador(i, s);
    const emUso = personagemEmUso(i, s);
    const acesso = acessoOraculo(
      papel,
      emUso?.assumido ?? false,
      ehServidorPrincipal(i.guildId, s.env),
    );
    if (i.options.getSubcommand() === 'esquecer') {
      await responder(i, {
        privado: true,
        content: `🔮 ${esquecerConversa(s, i.guildId, i.user.id)}`,
      });
      return;
    }

    if (i.options.getSubcommand() === 'memoria') {
      const e = embedDaMemoria(s, i.guildId, i.user.id, acesso);
      await responder(i, { privado: true, embeds: [e] });
      return;
    }

    const canal = s.dados.servidores.obter(i.guildId)?.canalOraculo;
    if (canal && canal !== i.channelId) {
      throw new ErroUsuario(`O Oráculo só responde em <#${canal}>.`);
    }
    exigirPergunta(s, i.guildId, i.user.id);

    const pergunta = i.options.getString('pergunta', true);
    const anexo = i.options.getAttachment('imagem');
    const privado = i.options.getBoolean('privado') ?? false;
    const inicio = Date.now();
    s.oraculo.aquecer(i.user.id);

    // Com um personagem assumido, o mestre pergunta como o jogador perguntaria.
    const querFicha = i.options.getBoolean('ficha');
    const buscarFicha = async (): Promise<{ ficha?: Ficha; semFicha: boolean }> => {
      if (!emUso || querFicha === false) return { semFicha: false };
      try {
        return { ficha: await s.fichas(i.guildId).buscarFicha(emUso.aba), semFicha: false };
      } catch (erro) {
        if (querFicha || !(erro instanceof ErroPlanilha)) throw erro;
        s.log.warn('Oráculo respondeu sem a ficha', { guild: i.guildId, tipo: erro.tipo });
        return { semFicha: true };
      }
    };
    const preparo = Promise.all([buscarFicha(), anexo ? baixarImagem(anexo) : undefined]);
    preparo.catch(() => undefined);
    await adiar(i, privado);
    const [{ ficha, semFicha }, imagem] = await preparo;
    const msPreparo = Date.now() - inicio;

    let msPrimeiroTexto: number | undefined;
    const previa = criarPrevia((texto) =>
      i.editReply({ embeds: embedsDaResposta(texto, pergunta, 'Escrevendo...', false)[0] ?? [] }),
    );
    const r = await s.oraculo
      .perguntar({
        guildId: i.guildId,
        usuarioId: i.user.id,
        texto: pergunta,
        acesso,
        ...(ficha ? { ficha } : {}),
        ...(imagem ? { imagem } : {}),
        aoReceber: (texto) => {
          msPrimeiroTexto ??= Date.now() - inicio;
          previa.mostrar(texto);
        },
      })
      .finally(() => previa.encerrar());

    s.log.info('oráculo respondeu', {
      modelo: r.modelo,
      tentativas: r.tentativas,
      ...r.uso,
      msPreparo,
      msPrimeiroTexto,
      msTotal: Date.now() - inicio,
    });

    // Respostas longas viram vários blocos (e, se preciso, mais de uma mensagem).
    const rodape = rodapeDaResposta(r, ficha, semFicha);
    const embeds = embedsDaResposta(r.texto, pergunta, rodape);
    await responder(i, { embeds: embeds[0] ?? [] });
    for (const g of embeds.slice(1)) {
      await i.followUp({ embeds: g, ...(privado ? { flags: MessageFlags.Ephemeral } : {}) });
    }
  },
};
