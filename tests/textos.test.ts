import { describe, expect, it } from 'vitest';
import { ASSUNTOS, botoesAjuda, PAGINAS_AJUDA, paginaAjuda } from '../src/bot/comandos/ajuda.ts';
import { descreverRegistro } from '../src/bot/comandos/ficha.ts';
import { COMANDOS } from '../src/bot/comandos/index.ts';
import { FAIXAS_D20 } from '../src/core/classificacao.ts';
import {
  COMPLICACOES_INVESTIGACAO,
  FALHAS_FURTIVIDADE,
  NIVEIS_INVESTIGACAO,
} from '../src/core/testes.ts';
import {
  ErroProvedor,
  MENSAGEM_ERRO,
  NOME_FALHA,
  nomeModelo,
} from '../src/oraculo/provedores/tipos.ts';

/** Hífen, travessão, meia risca e sublinhado não aparecem em nenhum texto mostrado no Discord. */
const PROIBIDOS = /[-_–—]/;

interface No {
  name: string;
  description?: string;
  choices?: { name: string }[];
  options?: No[];
}

/** Todos os textos visíveis de um comando: nomes, descrições e escolhas, com o caminho de cada um. */
function textos(no: No, caminho = ''): [string, string][] {
  const aqui = `${caminho} ${no.name}`.trim();
  const lista: [string, string][] = [[`${aqui} (nome)`, no.name]];
  if (no.description !== undefined) lista.push([aqui, no.description]);
  for (const c of no.choices ?? []) lista.push([`${aqui} (escolha)`, c.name]);
  for (const o of no.options ?? []) lista.push(...textos(o, aqui));
  return lista;
}

describe('textos dos comandos', () => {
  const todos = COMANDOS.flatMap((c) => textos(c.dados as No));

  it('não usam hífen, travessão nem sublinhado', () => {
    const ruins = todos.filter(([, t]) => PROIBIDOS.test(t));
    expect(ruins).toEqual([]);
  });

  it('cabem nos limites do Discord', () => {
    for (const [onde, t] of todos) {
      expect(t.length, onde).toBeGreaterThan(0);
      expect(t.length, onde).toBeLessThanOrEqual(100);
    }
  });

  it('não repetem descrições vagas de uma palavra só', () => {
    const vagas = todos.filter(
      ([onde, t]) => !onde.endsWith('(nome)') && !onde.endsWith('(escolha)') && !t.includes(' '),
    );
    expect(vagas).toEqual([]);
  });
});

describe('/ajuda', () => {
  it('tem uma página para cada assunto, dentro dos limites do Discord', () => {
    for (const a of ASSUNTOS) {
      const e = paginaAjuda(a).toJSON();
      const tamanho =
        (e.title?.length ?? 0) +
        (e.description?.length ?? 0) +
        (e.footer?.text.length ?? 0) +
        (e.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
      expect(tamanho, a).toBeLessThanOrEqual(6000);
      expect(e.description?.length ?? 0, a).toBeLessThanOrEqual(4096);
      for (const f of e.fields ?? [])
        expect(f.value.length, `${a}: ${f.name}`).toBeLessThanOrEqual(1024);
    }
  });

  it('não usa hífen, travessão nem sublinhado', () => {
    for (const a of ASSUNTOS) {
      const p = PAGINAS_AJUDA[a];
      const blocos = [
        p.botao,
        p.titulo,
        p.descricao,
        ...p.campos.flatMap((c) => [c.nome, c.valor]),
      ];
      for (const b of blocos) expect(b, a).not.toMatch(PROIBIDOS);
    }
  });

  it('marca o assunto aberto e liga todos os outros', () => {
    const linhas = botoesAjuda('testes').map((l) => l.toJSON());
    const botoes = linhas.flatMap((l) => l.components) as {
      custom_id: string;
      disabled?: boolean;
    }[];
    expect(botoes).toHaveLength(ASSUNTOS.length);
    expect(botoes.filter((b) => b.disabled).map((b) => b.custom_id)).toEqual(['ajuda|testes']);
  });
});

describe('mensagens padrão', () => {
  it('regras e erros de IA não usam hífen, travessão nem sublinhado', () => {
    const mensagens = [
      ...Object.values(MENSAGEM_ERRO),
      ...Object.values(NOME_FALHA),
      ...FAIXAS_D20.flatMap((f) => [f.nome, f.descricao]),
      ...Object.values(NIVEIS_INVESTIGACAO).map((n) => n.descricao),
      ...Object.values(COMPLICACOES_INVESTIGACAO),
      ...Object.values(FALHAS_FURTIVIDADE),
    ];
    for (const m of mensagens) expect(m).not.toMatch(PROIBIDOS);
  });

  it('mostra nomes de modelo legíveis', () => {
    expect(nomeModelo('gemini-2.5-flash')).toBe('Gemini 2.5 Flash');
    expect(nomeModelo('models/gemini-flash-latest')).toBe('Gemini Flash Latest');
    expect(nomeModelo('claude-haiku-5-5')).toBe('Claude Haiku 5.5');
    expect(nomeModelo('gpt-4o-mini')).toBe('GPT 4o Mini');
  });

  it('resume falhas do provedor sem expor identificadores técnicos', () => {
    const e = new ErroProvedor('sobrecarregado', undefined, 'tentei claude-haiku-5-5 (cota_x)');
    expect(e.message).toContain('Detalhe: tentei claude haiku 5 5 (cota x).');
    expect(e.message).not.toMatch(PROIBIDOS);
  });

  it('descreve o histórico em português, sem códigos internos', () => {
    expect(
      descreverRegistro({
        acao: 'ficha.editar',
        alvo: 'Ravi',
        detalhes: { campo: 'apelido', para: 'Andarilho' },
      }),
    ).toBe('mudou Apelido de **Ravi** para "Andarilho"');
    expect(
      descreverRegistro({ acao: 'vinculo.aprovar', alvo: 'Ravi', detalhes: { jogador: '42' } }),
    ).toBe('ligou <@42> a **Ravi**');
    expect(descreverRegistro({ acao: 'config.ia.chave', alvo: null, detalhes: null })).toBe(
      'mudou a configuração do servidor',
    );
  });
});
