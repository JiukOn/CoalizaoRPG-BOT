import { pedeMemoria, podeSerPublico } from '@coalizao/compartilhado/comandos.ts';
import type {
  ComandoDaMesa,
  NomesDoCatalogo,
  RespostaDoBot,
} from '@coalizao/compartilhado/mensagens.ts';
import type { EmbedBuilder } from 'discord.js';
import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import { ErroPlanilha } from '../sheets/cliente.ts';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import {
  acharEfeitos,
  acharHabilidades,
  acharItem,
  CATEGORIAS,
  embedEfeito,
  embedHabilidade,
  embedItem,
  paginaDaLista,
} from './comandos/catalogo.ts';
import { descreverIa } from './comandos/ia.ts';
import {
  acessoOraculo,
  embedDaMemoria,
  esquecerConversa,
  exigirPergunta,
  rodapeDaResposta,
} from './comandos/oraculo.ts';
import { ErroUsuario, mensagemDeErro } from './erros.ts';
import { ehPagina, PAGINAS, paginaFicha, type Pagina } from './fichaVisual.ts';
import { LimiteUso, type Papel } from './permissoes.ts';
import { ehServidorPrincipal, type Servicos } from './servicos.ts';

type Resposta = Omit<RespostaDoBot, 'type' | 'pedido'>;
type PapelNoServidor = (guildId: string, usuarioId: string) => Promise<Papel>;

interface Pessoa {
  usuarioId: string;
  papel: Papel;
  personagem: string | null;
}

const TITULO_ORACULO = '🔮 Oráculo do Planejamento';
const MAX_TEXTO = 60_000;
const SEM_CONTA =
  'Para usar este comando, entre na mesa com `/mesa entrar`, no Discord. Assim o bot sabe quem você é.';

export function paraOChat(texto: string): string {
  return texto
    .replace(/^#{1,6}\s+(.+)$/gm, (_, titulo: string) => `**${titulo.replace(/\*\*/g, '')}**`)
    .replace(/`([^`\n]+)`/g, '**$1**')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .replace(/\\([\\*_`~|>#[\]()-])/g, '$1');
}

function textoDoEmbed(e: EmbedBuilder): Resposta {
  const { title = '', description, fields = [], footer } = e.data;
  const campos = fields.map(({ name, value }) =>
    /[\p{L}\p{N}]/u.test(name) ? `**${name}:** ${value}` : value,
  );
  return {
    titulo: title,
    texto: paraOChat([description, ...campos].filter(Boolean).join('\n')),
    ...(footer?.text ? { rodape: footer.text } : {}),
  };
}

function juntar(embeds: EmbedBuilder[], seNada: string): Resposta {
  const [primeira, ...outras] = embeds.map(textoDoEmbed);
  if (!primeira) throw new ErroUsuario(seNada);
  const resto = outras.map((r) => `**${r.titulo}**\n${r.texto}\n${r.rodape ?? ''}`);
  return { ...primeira, texto: [primeira.texto, ...resto].join('\n\n') };
}

function exigirTexto(m: ComandoDaMesa, exemplo: string): string {
  const texto = m.texto.trim();
  if (!texto) throw new ErroUsuario(`Falta dizer o quê. Por exemplo: **${exemplo}**`);
  return texto;
}

function listar(m: ComandoDaMesa, s: Servicos): Resposta {
  const [, nome = '', pagina] = /^(.*?)\s*(\d+)?$/.exec(m.texto.trim()) ?? [];
  const busca = chaveBusca(nome);
  const categorias = Object.values(CATEGORIAS);
  const cat =
    categorias.find((c) => chaveBusca(c.titulo) === busca) ??
    (busca ? categorias.find((c) => chaveBusca(c.titulo).startsWith(busca)) : undefined);
  if (!cat) {
    throw new ErroUsuario(
      `Escolha uma destas listas: ${categorias.map((c) => c.titulo).join(', ')}. Por exemplo: **/lista itens 2**`,
    );
  }
  const lista = paginaDaLista(s.catalogo, cat, Number(pagina ?? 1));
  return {
    titulo: `📚 ${cat.titulo}`,
    texto: lista.texto,
    rodape: `Página ${lista.pagina} de ${lista.total}`,
  };
}

function lerPaginaDaFicha(texto: string): { nome: string; pagina: Pagina } {
  const palavras = texto.trim().split(/\s+/);
  const pagina = chaveBusca(palavras.at(-1) ?? '');
  return ehPagina(pagina)
    ? { nome: palavras.slice(0, -1).join(' '), pagina }
    : { nome: palavras.join(' '), pagina: 'resumo' };
}

export function nomesDoCatalogo(c: Catalogo): NomesDoCatalogo {
  const nomes = (lista: readonly { nome: string }[]) =>
    [...new Set(lista.map((x) => x.nome))].sort((a, b) => a.localeCompare(b, 'pt'));
  return {
    listas: Object.values(CATEGORIAS).map((x) => x.titulo),
    itens: nomes(c.itens.todos),
    habilidades: nomes(c.habilidades.todos),
    efeitos: nomes(c.efeitos.todos),
  };
}

export function atenderMesa(s: Servicos, papelNoServidor: PapelNoServidor) {
  const limite = new LimiteUso(8, 15_000);

  async function reconhecer(mesa: MesaVtt, m: ComandoDaMesa): Promise<Pessoa> {
    const conta = m.mestre
      ? { usuarioId: mesa.criadoPor, personagem: null }
      : m.conta && s.dados.mesas.quemEntrou(mesa.mesa, m.conta);
    if (!conta) throw new ErroUsuario(SEM_CONTA);
    const papel = await papelNoServidor(mesa.guildId, conta.usuarioId);
    if (papel === 'nenhum') {
      throw new ErroUsuario('A sua conta não tem mais o cargo de jogador no Discord da mesa.');
    }
    return { ...conta, papel };
  }

  const podeAbrir = (mesa: MesaVtt, { usuarioId, papel }: Pessoa, aba: string) =>
    papel === 'mestre' || s.dados.vinculos.ehDono(mesa.guildId, usuarioId, aba);

  async function fichaDaPergunta(mesa: MesaVtt, m: ComandoDaMesa, p: Pessoa) {
    if (m.todos || !p.personagem || !podeAbrir(mesa, p, p.personagem)) return { semFicha: false };
    try {
      const ficha: Ficha = await s.fichas(mesa.guildId).buscarFicha(p.personagem);
      return { ficha, semFicha: false };
    } catch (erro) {
      if (!(erro instanceof ErroPlanilha)) throw erro;
      return { semFicha: true };
    }
  }

  async function perguntar(mesa: MesaVtt, m: ComandoDaMesa): Promise<Resposta> {
    const pessoa = await reconhecer(mesa, m);
    const { guildId } = mesa;
    const { usuarioId, papel } = pessoa;
    const acesso =
      m.mestre && !m.todos
        ? acessoOraculo(papel, false, ehServidorPrincipal(guildId, s.env))
        : 'publico';
    if (pedeMemoria(m.texto)) {
      if (chaveBusca(m.texto) === 'memoria') {
        return textoDoEmbed(embedDaMemoria(s, guildId, usuarioId, acesso));
      }
      return { titulo: TITULO_ORACULO, texto: esquecerConversa(s, guildId, usuarioId) };
    }
    const pergunta = exigirTexto(m, '/oraculo Como funciona a aura?');
    exigirPergunta(s, guildId, usuarioId);
    const inicio = Date.now();
    s.oraculo.aquecer(usuarioId);
    const { ficha, semFicha } = await fichaDaPergunta(mesa, m, pessoa);
    const r = await s.oraculo.perguntar({
      guildId,
      usuarioId,
      texto: pergunta,
      acesso,
      ...(ficha ? { ficha } : {}),
    });
    s.log.info('oráculo respondeu na mesa do VTT', {
      modelo: r.modelo,
      tentativas: r.tentativas,
      ...r.uso,
      msTotal: Date.now() - inicio,
    });
    return {
      titulo: TITULO_ORACULO,
      texto: `**Pergunta:** ${pergunta}\n\n${paraOChat(r.texto) || 'O Oráculo ficou em silêncio.'}`,
      rodape: rodapeDaResposta(r, ficha, semFicha),
    };
  }

  async function abrirFicha(mesa: MesaVtt, m: ComandoDaMesa): Promise<Resposta> {
    const pessoa = await reconhecer(mesa, m);
    const { nome, pagina } = lerPaginaDaFicha(m.texto);
    const pedida = nome || pessoa.personagem;
    if (!pedida)
      throw new ErroUsuario('Diga de quem é a ficha. Por exemplo: **/ficha Ana atributos**');
    if (!m.mestre && nome && chaveBusca(nome) !== chaveBusca(pessoa.personagem ?? '')) {
      throw new ErroUsuario(
        `Aqui você só abre a sua própria ficha. As páginas são: ${PAGINAS.join(', ')}.`,
      );
    }
    const fichas = s.fichas(mesa.guildId);
    const aba = await fichas.encontrarAba(pedida);
    if (!aba || !podeAbrir(mesa, pessoa, aba)) {
      throw new ErroUsuario(
        m.mestre
          ? `Não encontrei a ficha "${pedida}" na planilha.`
          : 'Esta ficha não está mais ligada à sua conta. Entre de novo com `/mesa entrar`.',
      );
    }
    return textoDoEmbed(paginaFicha(await fichas.buscarFicha(aba), pagina, s.catalogo));
  }

  async function responder(mesa: MesaVtt, m: ComandoDaMesa): Promise<Resposta> {
    switch (m.comando) {
      case 'oraculo':
        return perguntar(mesa, m);
      case 'ficha':
        return abrirFicha(mesa, m);
      case 'ia': {
        const { usuarioId } = await reconhecer(mesa, m);
        return {
          titulo: '🔮 Suas chaves de IA',
          texto: paraOChat(
            `${descreverIa(usuarioId, s)}\n\nPara cadastrar ou trocar uma chave, use \`/ia chave\` no Discord. Nunca escreva a chave aqui no chat.`,
          ),
        };
      }
      case 'item': {
        const item = acharItem(s.catalogo, exigirTexto(m, '/item espada'));
        return juntar(
          item ? [embedItem(item)] : [],
          'Não encontrei esse item. Veja todos com **/lista itens**',
        );
      }
      case 'habilidade':
        return juntar(
          acharHabilidades(s.catalogo, exigirTexto(m, '/habilidade cura')).map(embedHabilidade),
          'Não encontrei essa habilidade. Veja todas com **/lista habilidades**',
        );
      case 'efeito':
        return juntar(
          acharEfeitos(s.catalogo, exigirTexto(m, '/efeito veneno')).map(embedEfeito),
          'Não encontrei esse efeito. Veja todos com **/lista efeitos**',
        );
      case 'lista':
        return listar(m, s);
    }
  }

  return async (mesa: MesaVtt, pedido: ComandoDaMesa): Promise<Resposta> => {
    const m = { ...pedido, todos: pedido.todos && podeSerPublico(pedido) };
    try {
      const espera = limite.usar(`${mesa.mesa}|${m.conta ?? m.quem}`);
      if (espera > 0) {
        throw new ErroUsuario(
          `Muitos comandos seguidos. Espere ${Math.ceil(espera / 1000)} segundos e tente de novo.`,
        );
      }
      const r = await responder(mesa, m);
      return { ...r, titulo: r.titulo.slice(0, 300), texto: r.texto.slice(0, MAX_TEXTO) };
    } catch (erro) {
      const { texto, inesperado } = mensagemDeErro(erro);
      if (inesperado) s.log.error('erro num comando da mesa do VTT', { nome: m.comando, erro });
      return { titulo: '⚠️ Não deu certo', texto: paraOChat(texto), falhou: true };
    }
  };
}
