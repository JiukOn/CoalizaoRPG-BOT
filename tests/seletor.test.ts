import { describe, expect, it } from 'vitest';
import { ordenarModelos, versaoDe } from '../src/oraculo/provedores/ranking.ts';
import {
  geracaoDe,
  MemoriaModelos,
  ProvedorAutomatico,
  resumirFalhas,
} from '../src/oraculo/provedores/seletor.ts';
import {
  ErroProvedor,
  erroPorStatus,
  type ModeloListado,
  type Pedido,
  type Provedor,
  type TipoErroProvedor,
} from '../src/oraculo/provedores/tipos.ts';

const PEDIDO: Pedido = {
  sistema: 's',
  mensagens: [{ papel: 'usuario', texto: 'oi' }],
  maxTokens: 10,
};
const lista = (...ids: string[]): ModeloListado[] => ids.map((id) => ({ id, modelo: id }));

describe('ranking de modelos', () => {
  it('lê a versão dos nomes', () => {
    expect(versaoDe('gemini-3.8-flash')).toEqual([3, 8]);
    expect(versaoDe('gemini-2.5-flash-preview-05-20')).toEqual([2, 5]);
    expect(versaoDe('claude-haiku-5-5')).toEqual([5, 5]);
    expect(versaoDe('claude-3-5-haiku-20241022')).toEqual([3, 5]);
    expect(versaoDe('gpt-4o-mini')).toEqual([4]);
    expect(versaoDe('gemini-flash-latest')).toEqual([]);
    expect(geracaoDe('gemini-3.8-flash')).toBe('gemini-3');
  });

  it('Google: leves e novos primeiro, sem modelos de imagem/áudio', () => {
    const ordem = ordenarModelos(
      'google',
      lista(
        'gemini-2.5-pro',
        'gemini-2.5-flash',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash',
        'gemini-3-flash-preview',
        'gemini-flash-latest',
        'gemini-3.8-flash-tts',
        'gemini-3.1-flash-image',
        'gemma-4-31b-it',
        'gemini-3.1-pro-preview',
        'gemini-4-neon',
      ),
    );
    expect(ordem).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-4-neon',
      'gemini-3.1-pro-preview',
      'gemini-2.5-pro',
    ]);
  });

  it('Anthropic e Azure', () => {
    expect(
      ordenarModelos(
        'anthropic',
        lista(
          'claude-opus-5-5',
          'claude-sonnet-5-5',
          'claude-haiku-5-5',
          'claude-3-5-haiku-20241022',
        ),
      ),
    ).toEqual([
      'claude-haiku-5-5',
      'claude-3-5-haiku-20241022',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
    ]);
    // No Azure o nome do deployment é livre; quem decide é o modelo por trás dele.
    expect(
      ordenarModelos('azure', [
        { id: 'principal', modelo: 'gpt-5.6-sol' },
        { id: 'barato', modelo: 'gpt-5.4-nano' },
        { id: 'voz', modelo: 'gpt-realtime' },
      ]),
    ).toEqual(['barato', 'principal']);
  });
});

describe('erros conhecidos', () => {
  it('classifica status HTTP', () => {
    const casos: [number, string | undefined, TipoErroProvedor][] = [
      [401, undefined, 'chave-invalida'],
      [429, undefined, 'cota'],
      [404, undefined, 'modelo-inexistente'],
      [400, 'This model maximum context length is 8192 tokens', 'grande-demais'],
      [413, undefined, 'grande-demais'],
      [400, 'bad field', 'invalido'],
      [503, undefined, 'sobrecarregado'],
      [529, undefined, 'sobrecarregado'],
      [504, undefined, 'tempo-esgotado'],
      [500, undefined, 'indisponivel'],
    ];
    for (const [status, detalhe, tipo] of casos)
      expect(erroPorStatus(status, detalhe).tipo).toBe(tipo);
  });

  it('resume as falhas no erro mais útil', () => {
    expect(
      resumirFalhas([
        { modelo: 'a', tipo: 'cota' },
        { modelo: 'b', tipo: 'cota' },
      ]).tipo,
    ).toBe('cota');
    expect(
      resumirFalhas([
        { modelo: 'a', tipo: 'tempo-esgotado' },
        { modelo: 'b', tipo: 'sobrecarregado' },
      ]).tipo,
    ).toBe('sobrecarregado');
    const e = resumirFalhas([
      { modelo: 'a', tipo: 'indisponivel' },
      { modelo: 'b', tipo: 'invalido' },
    ]);
    expect(e.tipo).toBe('sem-modelo');
    expect(e.message).toContain('a: indisponivel');
  });
});

/** Provedor falso: cada modelo responde, falha com um tipo, ou trava até o sinal. */
function montar(
  comportamento: Record<string, TipoErroProvedor | 'ok' | 'trava'>,
  o: {
    modelos?: string[];
    listar?: () => Promise<ModeloListado[]>;
    fixo?: string | null;
    tentativas?: number;
    tempo?: { por: number; total: number };
    memoria?: MemoriaModelos;
    agora?: () => number;
  } = {},
) {
  const chamados: string[] = [];
  const criar = (modelo: string): Provedor => ({
    nome: 'google',
    testar: () => Promise.resolve(),
    gerar: (p) => {
      chamados.push(modelo);
      const c = comportamento[modelo] ?? 'modelo-inexistente';
      if (c === 'ok') return Promise.resolve({ texto: `oi de ${modelo}`, cortada: false, modelo });
      if (c === 'trava') {
        return new Promise((_, rejeitar) => {
          p.sinal?.addEventListener('abort', () => {
            rejeitar(p.sinal?.reason as Error);
          });
        });
      }
      return Promise.reject(new ErroProvedor(c));
    },
  });
  const provedor = new ProvedorAutomatico({
    nome: 'google',
    listar:
      o.listar ?? (() => Promise.resolve(lista(...(o.modelos ?? Object.keys(comportamento))))),
    criar,
    modeloFixo: o.fixo ?? null,
    estado: (o.memoria ?? new MemoriaModelos()).estado('k'),
    opcoes: {
      tentativas: o.tentativas ?? 5,
      tempoPorTentativaMs: o.tempo?.por ?? 1000,
      tempoTotalMs: o.tempo?.total ?? 10_000,
    },
    ...(o.agora ? { agora: o.agora } : {}),
  });
  return { provedor, chamados };
}

describe('seletor de modelos', () => {
  it('passa para o próximo modelo quando um está sobrecarregado', async () => {
    const { provedor, chamados } = montar({
      'gemini-3.8-flash': 'sobrecarregado',
      'gemini-3.7-flash': 'ok',
    });
    const r = await provedor.gerar(PEDIDO);
    expect(r).toMatchObject({ modelo: 'gemini-3.7-flash', tentativas: 2 });
    expect(chamados).toEqual(['gemini-3.8-flash', 'gemini-3.7-flash']);
  });

  it('corta uma tentativa travada pelo tempo limite', async () => {
    const { provedor, chamados } = montar(
      { 'gemini-3.8-flash': 'trava', 'gemini-2.5-flash': 'ok' },
      { tempo: { por: 50, total: 5000 } },
    );
    const r = await provedor.gerar(PEDIDO);
    expect(r.modelo).toBe('gemini-2.5-flash');
    expect(chamados).toEqual(['gemini-3.8-flash', 'gemini-2.5-flash']);
  });

  it('depois de 2 falhas de carga numa geração, pula para a próxima', async () => {
    const { provedor, chamados } = montar({
      'gemini-3.8-flash': 'sobrecarregado',
      'gemini-3.7-flash': 'tempo-esgotado',
      'gemini-3.6-flash': 'ok',
      'gemini-2.5-flash': 'ok',
    });
    expect((await provedor.gerar(PEDIDO)).modelo).toBe('gemini-2.5-flash');
    expect(chamados).toEqual(['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-2.5-flash']);
  });

  it('respeita o limite de tentativas e explica o que houve', async () => {
    const { provedor, chamados } = montar(
      { 'gemini-3.8-flash': 'cota', 'gemini-3.7-flash': 'cota', 'gemini-2.5-flash': 'ok' },
      { tentativas: 2 },
    );
    await expect(provedor.gerar(PEDIDO)).rejects.toMatchObject({ tipo: 'cota' });
    expect(chamados).toHaveLength(2);
  });

  it('respeita o tempo total', async () => {
    const { provedor, chamados } = montar(
      { 'gemini-3.8-flash': 'trava', 'gemini-2.5-flash': 'trava', 'gemini-1.5-flash': 'ok' },
      { tempo: { por: 2500, total: 4000 } },
    );
    await expect(provedor.gerar(PEDIDO)).rejects.toMatchObject({ tipo: 'tempo-esgotado' });
    expect(chamados).toEqual(['gemini-3.8-flash']);
  });

  it('para na hora com chave inválida, recusa ou pedido grande demais', async () => {
    for (const tipo of ['chave-invalida', 'recusado', 'grande-demais'] as const) {
      const { provedor, chamados } = montar({ 'gemini-3.8-flash': tipo, 'gemini-2.5-flash': 'ok' });
      await expect(provedor.gerar(PEDIDO)).rejects.toMatchObject({ tipo });
      expect(chamados).toEqual(['gemini-3.8-flash']);
    }
  });

  it('modelo fixo vem primeiro, mas tem reserva', async () => {
    const { provedor, chamados } = montar(
      { 'gemini-3.8-flash': 'ok', 'gemini-2.5-pro': 'modelo-inexistente' },
      { fixo: 'gemini-2.5-pro' },
    );
    expect((await provedor.gerar(PEDIDO)).modelo).toBe('gemini-3.8-flash');
    expect(chamados).toEqual(['gemini-2.5-pro', 'gemini-3.8-flash']);
  });

  it('lembra os modelos que falharam e os deixa no fim da fila por um tempo', async () => {
    let agora = 0;
    const memoria = new MemoriaModelos();
    const comportamento: Record<string, 'ok' | 'sobrecarregado'> = {
      'gemini-3.8-flash': 'sobrecarregado',
      'gemini-2.5-flash': 'ok',
    };
    const a = montar(comportamento, { memoria, agora: () => agora });
    await a.provedor.gerar(PEDIDO);
    const b = montar(comportamento, { memoria, agora: () => agora });
    await b.provedor.gerar(PEDIDO);
    expect(b.chamados).toEqual(['gemini-2.5-flash']);
    agora += 11 * 60_000; // passou o castigo
    comportamento['gemini-3.8-flash'] = 'ok';
    const c = montar(comportamento, { memoria, agora: () => agora });
    expect((await c.provedor.gerar(PEDIDO)).modelo).toBe('gemini-3.8-flash');
  });

  it('sem lista de modelos, usa a reserva; chave inválida na listagem para tudo', async () => {
    const semLista = montar(
      { 'gemini-flash-latest': 'ok' },
      { listar: () => Promise.reject(new ErroProvedor('indisponivel')) },
    );
    expect((await semLista.provedor.gerar(PEDIDO)).modelo).toBe('gemini-flash-latest');
    const chaveRuim = montar(
      { 'gemini-3.8-flash': 'ok' },
      { listar: () => Promise.reject(new ErroProvedor('chave-invalida')) },
    );
    await expect(chaveRuim.provedor.testar()).rejects.toMatchObject({ tipo: 'chave-invalida' });
    await expect(chaveRuim.provedor.gerar(PEDIDO)).rejects.toMatchObject({
      tipo: 'chave-invalida',
    });
  });
});
