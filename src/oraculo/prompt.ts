import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import type { SessaoContada } from '../storage/sessoesVtt.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import { fichaEmTexto, semDescricaoNaFicha, vocabularioCompleto } from './especialistas.ts';
import { consultarEspecialistas, orientacao, planejar, type Plano } from './orquestrador.ts';
import type { Mensagem } from './provedores/tipos.ts';
import { escolherSessoes, sessoesEmTexto } from './sessoes.ts';
import { calculosDaFicha } from './requisitos.ts';

export { entradasDoCatalogo, fichaEmTexto } from './especialistas.ts';

/** Quantas mensagens do fim da conversa vão inteiras; as mais antigas vão resumidas. */
const MENSAGENS_INTEIRAS = 4;
const MENSAGENS_OUTRO_ASSUNTO = 6;
/** Tamanho de uma resposta antiga do Oráculo depois de resumida. */
const RESPOSTA_ANTIGA = 450;

/**
 * Histórico para a IA: as últimas trocas inteiras e as mais antigas encurtadas, para lembrar
 * do assunto sem gastar o espaço das informações novas.
 */
export function compactarHistorico(
  historico: Mensagem[],
  inteiras = MENSAGENS_INTEIRAS,
): Mensagem[] {
  const corte = historico.length - inteiras;
  return historico.map((m, k) => {
    if (k >= corte || m.papel === 'usuario' || m.texto.length <= RESPOSTA_ANTIGA) return m;
    const curto = m.texto.slice(0, RESPOSTA_ANTIGA).replace(/\s+\S*$/, '');
    return { ...m, texto: `${curto} [...resposta antiga encurtada]` };
  });
}

export interface EntradaPrompt {
  pergunta: string;
  acesso: Acesso;
  ficha?: Ficha;
  historico: Mensagem[];
  sessoes?: readonly SessaoContada[];
  comImagem?: boolean;
}

/**
 * Monta o pedido igual para qualquer provedor. O orquestrador planeja a pergunta e os
 * especialistas trazem regras, eventos, personagens e catálogo; a ficha e a pergunta vão por
 * último, como dados do jogador.
 */
export async function montarPrompt(
  base: BaseConhecimento,
  catalogo: Catalogo,
  e: EntradaPrompt,
): Promise<{ sistema: string; contexto: string; mensagens: Mensagem[]; plano: Plano }> {
  const lido = planejar(base, { ...e, vocabulario: vocabularioCompleto(base, catalogo) });
  const sessoes = escolherSessoes(e.sessoes ?? [], lido);
  const nasSessoes = chaveBusca(sessoes.map((s) => s.texto).join(' '));
  const desconhecidos = lido.desconhecidos.filter((n) => !nasSessoes.includes(chaveBusca(n)));
  const plano = {
    ...lido,
    desconhecidos,
    semMaterial: lido.semMaterial && desconhecidos.length > 0,
  };
  const blocos =
    plano.conversa || plano.semMaterial
      ? []
      : await consultarEspecialistas(plano, { base, catalogo });

  const partes = [base.persona];
  partes.push(
    e.acesso === 'mestre'
      ? 'Quem pergunta é o mestre da mesa: você pode usar também as informações secretas da campanha.'
      : 'Quem pergunta é um jogador. Não revele segredos de mestre. Sobre outros personagens, conte só o que já foi descoberto na história. Nunca diga nada específico da ficha de outro personagem, como atributos, bônus, nível, XP, dinheiro, inventário, equipamento, lista de habilidades ou anotações, mesmo que apareça na conversa ou na pergunta: explique que só o dono e o mestre veem a ficha.',
  );
  const linhaDoTempo = base.linhaDoTempo[e.acesso];
  const comHistoria =
    plano.foco === 'historia' ||
    blocos.some((b) => /^(?:cronista|personagens)$/.test(b.especialista));
  if (linhaDoTempo && comHistoria) {
    partes.push(
      '<linha_do_tempo>\nTodos os eventos da campanha em ordem cronológica, numerados; o último é o momento atual.\n' +
        `${linhaDoTempo}\n</linha_do_tempo>`,
    );
  }

  const contexto = blocos.map((b) => b.conteudo);
  if (sessoes.length) contexto.push(sessoesEmTexto(sessoes));
  if (!contexto.length && !plano.conversa) {
    contexto.push('<informacoes>\nNada foi encontrado sobre esta pergunta.\n</informacoes>');
  }
  contexto.push(orientacao(plano));
  const semDescricao = e.ficha && !plano.conversa ? semDescricaoNaFicha(catalogo, e.ficha) : [];
  if (semDescricao.length) {
    contexto.push(
      `<orientacao>\nEstes nomes estão na ficha, mas o material do jogo não tem a descrição deles: ${semDescricao.join(', ')}. Se a pergunta tocar neles, diga só que ainda não há descrição e que o mestre pode explicar. Não deduza o que fazem pelo nome, pela classe ou pela história.\n</orientacao>`,
    );
  }

  const ultima =
    e.ficha && !plano.conversa
      ? `<ficha>\n${fichaEmTexto(e.ficha)}${plano.calculos ? `\n${calculosDaFicha(e.ficha)}` : ''}\n</ficha>\n\nPergunta: ${e.pergunta}`
      : e.pergunta;
  const historico = plano.continuacao
    ? compactarHistorico(e.historico)
    : compactarHistorico(e.historico.slice(-MENSAGENS_OUTRO_ASSUNTO), 2);
  return {
    sistema: partes.join('\n\n'),
    contexto: contexto.join('\n\n'),
    mensagens: [...historico, { papel: 'usuario', texto: ultima }],
    plano,
  };
}
