import { ATRIBUTOS } from '../core/atributos.ts';
import { nomesAura, type Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { chaveBusca } from '../core/text.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import type { Mensagem } from './provedores/tipos.ts';

/** Teto do bloco de referências (≈ 3 mil tokens). */
const LIMITE_REFERENCIAS = 11_000;
const LIMITE_CATALOGO = 4_000;

/** Remove marcadores que poderiam fechar os blocos de dados do prompt. */
function limpar(texto: string): string {
  return texto
    .replace(/<\/?(?:ficha|referencias|referencia|catalogo|linha_do_tempo)[^>]*>/gi, '')
    .trim();
}

/** Ficha em texto compacto, só com o que ajuda o Oráculo. */
export function fichaEmTexto(f: Ficha): string {
  const linhas: string[] = [];
  const campo = (rotulo: string, valor: string | number | null | undefined) => {
    if (valor !== null && valor !== undefined && valor !== '') linhas.push(`${rotulo}: ${valor}`);
  };
  campo('Nome', f.nome ?? f.aba);
  campo('Espécie', f.especie);
  campo('Classe', f.classe);
  campo('Nível', f.nivel);
  campo('XP', f.xp ? `${f.xp.atual}${f.xp.proximo ? `/${f.xp.proximo}` : ''}` : null);
  campo('Aura', f.aura);
  campo('Personalidade', f.personalidade);
  campo('Guilda', f.guilda);
  campo('Efeito', f.efeito);
  linhas.push(
    'Atributos (final/bônus): ' +
      ATRIBUTOS.map((a) => `${a} ${f.atributos[a].final}/${f.atributos[a].bonus}`).join(', '),
  );
  campo('Legado', f.legado);
  if (f.habilidades.length) linhas.push(`Habilidades: ${f.habilidades.join('; ')}`);
  const equip = Object.entries(f.equipamento)
    .filter(([, e]) => e?.nome)
    .map(([slot, e]) => `${slot}: ${e?.nome ?? ''}`);
  if (equip.length) linhas.push(`Equipamento: ${equip.join('; ')}`);
  if (f.inventario.length)
    linhas.push(`Inventário: ${f.inventario.map((i) => i.texto).join('; ')}`);
  campo('História', f.historia?.slice(0, 800));
  return limpar(linhas.join('\n'));
}

/** Entradas do catálogo citadas na pergunta ou presentes na ficha (habilidades, itens, aura…). */
export function entradasDoCatalogo(catalogo: Catalogo, consulta: string, ficha?: Ficha): string[] {
  const alvo = chaveBusca(
    [
      consulta,
      ficha?.aura,
      ficha?.personalidade,
      ficha?.legado,
      ...(ficha?.habilidades ?? []),
      ...Object.values(ficha?.equipamento ?? {}).map((e) => e?.nome),
    ]
      .filter(Boolean)
      .join(' | '),
  );
  const cita = (nome: string) => {
    const k = chaveBusca(nome);
    return k.length >= 4 && alvo.includes(k);
  };
  const saida: string[] = [];
  for (const h of catalogo.habilidades.todos) {
    if (!cita(h.nome)) continue;
    let t = `Habilidade ${h.tipo} "${h.nome}": ${h.descricao}`;
    if (h.requisitos) t += ` Requisitos: ${h.requisitos}.`;
    if (h.peculiaridades) t += ` Peculiaridades: ${h.peculiaridades}.`;
    saida.push(t);
  }
  for (const i of catalogo.itens.todos) {
    if (!cita(i.nome)) continue;
    const extras = (
      [
        ['modificação', i.modificacao],
        ['bônus', i.bonus],
        ['dano', i.dano],
        ['defesa', i.defesa],
        ['efeito', i.efeito],
        ['habilidade', i.habilidade],
        ['requisitos', i.requisitos],
        ['custo', i.custo],
      ] as const
    )
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v ?? ''}`)
      .join('; ');
    saida.push(`Item (${i.tipo}) "${i.nome}": ${i.descricao}${extras ? ` (${extras})` : ''}`);
  }
  for (const a of catalogo.auras.todos)
    if (nomesAura(a.nome).some(cita)) saida.push(`Aura "${a.nome}": ${a.descricao}`);
  for (const p of catalogo.personalidades.todos) {
    if (cita(p.nome)) saida.push(`Personalidade "${p.nome}": ${p.descricao}`);
  }
  for (const e of catalogo.efeitos.todos) {
    if (cita(e.nome) && e.descricao) saida.push(`Efeito (${e.tipo}) "${e.nome}": ${e.descricao}`);
  }
  return saida;
}

/** Palavras que indicam pergunta sobre a história da campanha. */
const SOBRE_HISTORIA =
  /\b(?:historia|aconteceu|acontecimentos?|campanha|cronologia|linha do tempo|agora|recente|ultim[oa]s?|antes|depois|primeir[oa])\b/;

export interface EntradaPrompt {
  pergunta: string;
  acesso: Acesso;
  ficha?: Ficha;
  historico: Mensagem[];
}

/**
 * Monta o pedido igual para qualquer provedor: persona e referências no sistema,
 * ficha como bloco de dados, histórico curto e a pergunta por último.
 */
export function montarPrompt(
  base: BaseConhecimento,
  catalogo: Catalogo,
  e: EntradaPrompt,
): { sistema: string; mensagens: Mensagem[] } {
  const consulta = [
    e.pergunta,
    ...e.historico.slice(-2).map((m) => m.texto),
    e.ficha?.classe,
    e.ficha?.especie,
  ]
    .filter(Boolean)
    .join(' ');
  const trechos = base.selecionar(consulta, e.acesso, LIMITE_REFERENCIAS);

  let catalogoTexto = '';
  for (const linha of entradasDoCatalogo(catalogo, e.pergunta, e.ficha)) {
    if (catalogoTexto.length + linha.length > LIMITE_CATALOGO) break;
    catalogoTexto += `- ${linha}\n`;
  }

  const partes = [base.persona];
  if (e.acesso === 'mestre') {
    partes.push(
      'Quem pergunta é o mestre da mesa: você pode usar também as referências secretas da campanha.',
    );
  } else {
    partes.push('Quem pergunta é um jogador. Não revele segredos de mestre.');
  }
  partes.push(
    '<referencias>\n' +
      (trechos.length
        ? trechos
            .map((t) => {
              const tags = t.tags.length ? ` tags="${t.tags.join(', ')}"` : '';
              return `<referencia titulo="${t.titulo}"${tags}>\n${t.texto}\n</referencia>`;
            })
            .join('\n')
        : '(nenhum trecho encontrado para esta pergunta)') +
      '\n</referencias>',
  );
  if (catalogoTexto) partes.push(`<catalogo>\n${catalogoTexto.trim()}\n</catalogo>`);

  // A linha do tempo situa os trechos de história (quando o trecho mais relevante é de história
  // ou a pergunta fala dela): o que veio antes, depois e onde o grupo está.
  const linhaDoTempo = base.linhaDoTempo[e.acesso];
  if (linhaDoTempo && (trechos[0]?.id || SOBRE_HISTORIA.test(chaveBusca(e.pergunta)))) {
    partes.push(
      '<linha_do_tempo>\nEventos da campanha em ordem cronológica; o último é o mais recente. ' +
        'Os detalhes de cada evento estão nas referências com o mesmo ID.\n' +
        `${linhaDoTempo}\n</linha_do_tempo>`,
    );
  }

  const ultima = e.ficha
    ? `<ficha>\n${fichaEmTexto(e.ficha)}\n</ficha>\n\nPergunta: ${e.pergunta}`
    : e.pergunta;
  return {
    sistema: partes.join('\n\n'),
    mensagens: [...e.historico, { papel: 'usuario', texto: ultima }],
  };
}
