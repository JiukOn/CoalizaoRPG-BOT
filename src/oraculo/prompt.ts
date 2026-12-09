import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import { fichaEmTexto } from './especialistas.ts';
import { consultarEspecialistas, orientacao, planejar, type Plano } from './orquestrador.ts';
import type { Mensagem } from './provedores/tipos.ts';

export { entradasDoCatalogo, fichaEmTexto } from './especialistas.ts';

/** Quantas mensagens do fim da conversa vão inteiras; as mais antigas vão resumidas. */
const MENSAGENS_INTEIRAS = 4;
/** Tamanho de uma resposta antiga do Oráculo depois de resumida. */
const RESPOSTA_ANTIGA = 450;

/**
 * Histórico para a IA: as últimas trocas inteiras e as mais antigas encurtadas, para lembrar
 * do assunto sem gastar o espaço das informações novas.
 */
export function compactarHistorico(historico: Mensagem[]): Mensagem[] {
  const corte = historico.length - MENSAGENS_INTEIRAS;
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
): Promise<{ sistema: string; mensagens: Mensagem[]; plano: Plano }> {
  const plano = planejar(base, e);
  const blocos = await consultarEspecialistas(plano, { base, catalogo });

  const partes = [base.persona];
  partes.push(
    e.acesso === 'mestre'
      ? 'Quem pergunta é o mestre da mesa: você pode usar também as informações secretas da campanha.'
      : 'Quem pergunta é um jogador. Não revele segredos de mestre.',
  );
  if (blocos.length) partes.push(...blocos.map((b) => b.conteudo));
  else partes.push('<informacoes>\nNada foi encontrado sobre esta pergunta.\n</informacoes>');

  // A linha do tempo situa os eventos: o que veio antes, depois e onde o grupo está.
  const linhaDoTempo = base.linhaDoTempo[e.acesso];
  if (linhaDoTempo && plano.foco !== 'regras') {
    partes.push(
      '<linha_do_tempo>\nTodos os eventos da campanha em ordem cronológica, numerados; o último é o momento atual.\n' +
        `${linhaDoTempo}\n</linha_do_tempo>`,
    );
  }
  partes.push(orientacao(plano));

  const ultima = e.ficha
    ? `<ficha>\n${fichaEmTexto(e.ficha)}\n</ficha>\n\nPergunta: ${e.pergunta}`
    : e.pergunta;
  return {
    sistema: partes.join('\n\n'),
    mensagens: [...compactarHistorico(e.historico), { papel: 'usuario', texto: ultima }],
    plano,
  };
}
