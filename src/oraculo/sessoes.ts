import { chaveBusca } from '../core/text.ts';
import type { SessaoContada } from '../storage/sessoesVtt.ts';
import { raiz, termosDe } from './conhecimento.ts';
import { limpar } from './especialistas.ts';
import type { Plano } from './orquestrador.ts';

const RECENTES = 3;
const MAX_SESSOES = 5;

const dia = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeZone: 'America/Sao_Paulo',
});

export function escolherSessoes(
  sessoes: readonly SessaoContada[],
  { foco, direcao, conversa, consulta }: Plano,
): SessaoContada[] {
  if (conversa || foco === 'regras') return [];
  const termos = termosDe(consulta).map(raiz);
  const recentes = foco === 'historia' || direcao === 'agora' ? RECENTES : 0;
  return sessoes
    .filter((s, k) => {
      if (k < recentes) return true;
      const texto = chaveBusca(s.texto);
      return termos.some((t) => t.length > 3 && texto.includes(t));
    })
    .slice(0, MAX_SESSOES);
}

export function sessoesEmTexto(sessoes: readonly SessaoContada[]): string {
  const blocos = sessoes.map(
    (s, k) =>
      `<sessao mesa="${limpar(s.mesa).replaceAll('"', "'")}" data="${dia.format(s.em)}"${k === 0 ? ' ordem="mais recente"' : ''}>\n${limpar(s.texto)}\n</sessao>`,
  );
  return `<sessoes>\nResumos das sessões jogadas, aprovados pelo mestre, da mais nova para a mais antiga. Todos os jogadores podem saber. O que estiver aqui e não estiver na linha do tempo é mais recente que ela.\n${blocos.join('\n')}\n</sessoes>`;
}
