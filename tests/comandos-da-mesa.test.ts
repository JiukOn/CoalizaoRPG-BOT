import { lerComandoDoBot } from '@coalizao/compartilhado/comandos.ts';
import type { ComandoDaMesa } from '@coalizao/compartilhado/mensagens.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atenderMesa } from '../src/bot/comandosDaMesa.ts';
import { paraOChat } from '../src/bot/embedNoChat.ts';
import type { Papel } from '../src/bot/permissoes.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { PlanilhaFalsa } from './planilhaFalsa.ts';
import { servicosFalsos, type PedidoFeito } from './servicosFalsos.ts';

const mesa: MesaVtt = {
  mesa: 'mesa',
  nome: 'Quinta',
  webhookId: '1',
  webhookToken: 't',
  mensagemId: '2',
  chave: 'k',
  guildId: 'g1',
  canalId: 'c',
  criadoPor: 'mestre',
};

let dados: Armazenamento;
let agora: number;
let servicos: Servicos;
let pedidos: PedidoFeito[];
let papeis: Record<string, Papel>;
let atender: ReturnType<typeof atenderMesa>;

beforeEach(() => {
  agora = Date.now();
  dados = abrirArmazenamento(':memory:', { agora: () => agora });
  dados.mesas.guardar(mesa);
  dados.vinculos.aprovar('g1', 'ana', 'Ana', 'mestre');
  dados.mesas.registrarEntrada('mesa', 'ana', 'Ana', 'conta-da-ana');
  const planilha = new PlanilhaFalsa().criar('Ana', { E5: 4321 }).criar('Bruno', { E5: 9876 });
  ({ servicos, pedidos } = servicosFalsos(dados, planilha, '# Aura\n- Vem da `alma`'));
  servicos.oraculo.guardarChave('ana', 'google', { chave: 'chave-da-ana' });
  servicos.oraculo.guardarChave('mestre', 'google', { chave: 'chave-do-mestre' });
  papeis = { ana: 'jogador', mestre: 'mestre' };
  atender = atenderMesa(servicos, (_g, u) => Promise.resolve(papeis[u] ?? 'nenhum'));
});
afterEach(() => {
  dados.fechar();
});

function escrever(texto: string, quem: Partial<ComandoDaMesa> = { conta: 'conta-da-ana' }) {
  const comando = lerComandoDoBot(texto);
  if (!comando) throw new Error(`não é comando: ${texto}`);
  return atender(mesa, {
    type: 'bot_comando',
    pedido: '1',
    quem: 'Ana',
    mestre: false,
    ...comando,
    ...quem,
  });
}
const comoMestre = { mestre: true, quem: 'Mestre' };

describe('leitura dos comandos', () => {
  it('entende acento, a forma do Discord e o pedido para todos', () => {
    expect(lerComandoDoBot('/Oráculo perguntar Quem sou?')).toEqual({
      comando: 'oraculo',
      texto: 'Quem sou?',
      todos: false,
    });
    expect(lerComandoDoBot('/item todos espada')).toMatchObject({ texto: 'espada', todos: true });
    expect(lerComandoDoBot('/oraculo Todos os reis morreram?')).toMatchObject({ todos: true });
    expect(lerComandoDoBot('/r 1d20')).toBeNull();
    expect(lerComandoDoBot('oraculo oi')).toBeNull();
  });

  it('ficha, memória e chaves nunca vão para todos, e a chave de IA não sai do chat', () => {
    expect(lerComandoDoBot('/ficha todos')?.todos).toBe(false);
    expect(lerComandoDoBot('/oraculo todos memória')?.todos).toBe(false);
    expect(lerComandoDoBot('/ia chave gemini SEGREDO')).toEqual({
      comando: 'ia',
      texto: '',
      todos: false,
    });
  });

  it('troca a formatação do Discord pela do chat', () => {
    expect(paraOChat('## **Um**\n- `x`\\*')).toBe('**Um**\n• **x***');
  });
});

describe('Oráculo na mesa', () => {
  it('usa a chave e a ficha de quem perguntou', async () => {
    const r = await escrever('/oraculo Quanto dinheiro eu tenho?');
    expect(r.texto).toContain('**Aura**\n• Vem da **alma**');
    expect(r.rodape).toContain('Ficha de Ana');
    expect(pedidos[0]?.chave).toBe('chave-da-ana');
    expect(pedidos[0]?.tudo).toContain('4321');
  });

  it('para todos, não leva a ficha', async () => {
    const r = await escrever('/oraculo todos Quanto dinheiro eu tenho?');
    expect(r.rodape).not.toContain('Ficha');
    expect(pedidos[0]?.tudo).not.toContain('4321');
  });

  it('só o Mestre em particular pergunta com o conteúdo secreto', async () => {
    const acessos: string[] = [];
    const original = servicos.oraculo.perguntar.bind(servicos.oraculo);
    servicos.oraculo.perguntar = (p) => {
      acessos.push(p.acesso);
      return original(p);
    };
    await escrever('/oraculo Quem é o vilão?', comoMestre);
    await escrever('/oraculo todos Quem é o vilão?', comoMestre);
    papeis.ana = 'mestre';
    await escrever('/oraculo Quem é o vilão?');
    papeis.mestre = 'jogador';
    await escrever('/oraculo Quem é o vilão?', comoMestre);
    expect(acessos).toEqual(['mestre', 'publico', 'publico', 'publico']);
    expect(pedidos.map((p) => p.chave)).toEqual([
      'chave-do-mestre',
      'chave-do-mestre',
      'chave-da-ana',
      'chave-do-mestre',
    ]);
  });

  it('recusa quem não entrou pelo Discord, conta inventada, vencida ou sem cargo', async () => {
    for (const conta of [undefined, 'inventada']) {
      const r = await escrever('/oraculo Oi?', { conta });
      expect(r).toMatchObject({ falhou: true });
      expect(r.texto).toContain('/mesa entrar');
    }
    papeis.ana = 'nenhum';
    expect((await escrever('/oraculo Oi?')).texto).toContain('cargo');
    papeis.ana = 'jogador';
    agora += 25 * 60 * 60_000;
    expect((await escrever('/oraculo Oi?')).falhou).toBe(true);
    expect(pedidos).toHaveLength(0);
  });

  it('mostra e apaga a mesma memória do Discord', async () => {
    await escrever('/oraculo O que é aura?');
    expect((await escrever('/oraculo memória')).texto).toContain('O que é aura?');
    await escrever('/oraculo esquecer');
    expect((await escrever('/oraculo memoria')).texto).toContain('não lembra');
  });
});

describe('ficha e catálogo na mesa', () => {
  it('o jogador abre só a própria ficha, e perde o acesso com o vínculo', async () => {
    expect((await escrever('/ficha')).texto).toContain('4321');
    expect((await escrever('/ficha atributos')).texto).toContain('Força');
    const outra = await escrever('/ficha Bruno');
    expect(outra).toMatchObject({ falhou: true });
    expect(outra.texto).not.toContain('9876');
    dados.vinculos.remover('g1', 'ana', 'Ana');
    expect((await escrever('/ficha')).falhou).toBe(true);
    await escrever('/oraculo Quanto dinheiro eu tenho?');
    expect(pedidos[0]?.tudo).not.toContain('4321');
  });

  it('o Mestre abre qualquer ficha', async () => {
    expect((await escrever('/ficha bruno resumo', comoMestre)).texto).toContain('9876');
  });

  it('o catálogo funciona sem conta e explica o que faltou', async () => {
    const semConta = { conta: undefined };
    const item = servicos.catalogo.itens.todos[0];
    expect((await escrever(`/item ${item?.nome ?? ''}`, semConta)).titulo).toContain(item?.nome);
    expect((await escrever('/lista itens 2', semConta)).rodape).toContain('Página 2');
    expect((await escrever('/lista', semConta)).falhou).toBe(true);
    expect((await escrever('/item', semConta)).texto).toContain('/item espada');
    expect((await escrever('/ia')).texto).toContain('/ia chave');
  });
});
