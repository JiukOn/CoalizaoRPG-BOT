import { describe, expect, it } from 'vitest';
import { ATRIBUTOS, bonusDe, type Atributo } from '../src/core/atributos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import type { Ficha } from '../src/core/ficha.ts';
import {
  BaseConhecimento,
  carregarConhecimento,
  dividirSecoes,
} from '../src/oraculo/conhecimento.ts';
import { habilidadesPossiveis, vocabularioCompleto } from '../src/oraculo/especialistas.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';
import type { Mensagem } from '../src/oraculo/provedores/tipos.ts';
import {
  avaliarRequisitos,
  pontosAteProximoBonus,
  situacaoNaFicha,
} from '../src/oraculo/requisitos.ts';
import { lerFicha } from '../src/sheets/parser.ts';

const base = carregarConhecimento();
const catalogo = carregarCatalogo();
const vocabulario = vocabularioCompleto(base, catalogo);

function fichaCom(valores: Partial<Record<Atributo, [number, number]>>, resto = {}): Ficha {
  const vazia = lerFicha('Ravi', []);
  const atributos = Object.fromEntries(
    ATRIBUTOS.map((a) => {
      const [multiplo, pontos] = valores[a] ?? [1, 3];
      const final = multiplo * pontos;
      return [a, { multiplo, base: pontos, mais: 0, menos: 0, final, bonus: bonusDe(final) }];
    }),
  ) as Ficha['atributos'];
  return { ...vazia, nome: 'Ravi', classe: 'Bardo', atributos, ...resto };
}

const conversa = (...textos: string[]): Mensagem[] =>
  textos.map((texto, i) => ({ papel: i % 2 ? 'assistente' : 'usuario', texto }));

async function pedir(pergunta: string, historico: Mensagem[] = [], ficha?: Ficha) {
  const r = await montarPrompt(base, catalogo, {
    pergunta,
    acesso: 'publico',
    historico,
    ...(ficha ? { ficha } : {}),
  });
  return { ...r, ultima: r.mensagens.at(-1)?.texto ?? '' };
}

describe('busca entende o jeito de perguntar', () => {
  const casos: [string, string][] = [
    ['como faço pra fugir de um golpe?', 'Teste de Destreza (1d20+DEX)'],
    ['minha espada pode estragar?', 'Durabilidade (DP)'],
    [
      'ataque corpo a corpo é força contra o quê?',
      '1d20 + FRC do atacante contra 1d20 + FRC do alvo',
    ],
    ['como desvio de um ataque em área?', 'Teste de Movimentação Curta'],
    ['quanto de dano o alvo reduz depois do acerto?', 'no máximo o bônus de FRC'],
    ['quanto xp preciso para subir de nível?', '20 vezes o nível atual'],
    ['para que serve a frase de efeito?', '+1 ponto no valor final de um atributo'],
    ['o que é metarealidade?', 'como nos manhwas'],
    ['se a aura ativar sozinha o que acontece?', 'mais de 12 evita a complicação'],
    ['como tiro um efeito psicológico?', 'o Mestre rola o segundo'],
    ['o que é dado de prejuízo?', 'é o mesmo que Desvantagem'],
    ['quem joga primeiro na briga?', '1d20 + DEX. Sempre'],
    ['o que acontece quando eu durmo?', 'O descanso não excederá 4 horas'],
    ['qual o dinheiro do jogo?', 'Ouris é a moeda'],
    ['como subo de level?', 'Pontos de Experiência (XP)'],
    ['tirei 1 no dado, e agora?', 'Um resultado de 1 é um Desastre'],
    ['como percebo se alguém tá mentindo?', 'identificar mentiras'],
    ['como funciona a furtvidade?', 'Teste de Furtividade, role 1d20'],
    ['quem é a polariz?', 'personagem nome="Polaris"'],
    ['quem é Apollo?', 'personagem nome="Apolo"'],
    ['o que faz a habilidade chammas?', '"Chamas"'],
    ['quem é o Ethan?', 'era um flautista popular e vaidoso'],
  ];
  it.each(casos)('"%s"', async (pergunta, esperado) => {
    expect((await pedir(pergunta)).contexto).toContain(esperado);
  });

  it('corrige erros de digitação sem trocar palavras comuns', () => {
    expect(vocabulario.corrigir('o que aconteceu na gerra dos porcos?')).toContain('guerra');
    const comuns =
      'recomenda uma dica pra comparar barco, bruxa, corda, tocha, pergunta, resposta, amanhã, dragão e serve';
    expect(vocabulario.corrigir(comuns)).toBe(comuns);
  });

  it('separa as regras por seção e diz de qual seção veio cada trecho', async () => {
    const longo = 'Texto de regra. '.repeat(40).trim();
    const secoes = dividirSecoes(`Combate:\n\n${longo}\n\nDescanso:\n\n${longo}`);
    expect(secoes.map((s) => s.secao)).toEqual(['Combate', 'Descanso']);
    expect((await pedir('como funciona a iniciativa?')).contexto).toContain(
      'titulo="Regras gerais: Combate"',
    );
  });
});

describe('conversa como contexto', () => {
  it('entende "ele" pela resposta anterior', async () => {
    const r = await pedir(
      'quem é ele?',
      conversa('quem lidera a Thanatos?', 'O líder é Ukel, o Novo Ascendente Humano.'),
    );
    expect(r.plano.personagens).toEqual(['Ukel']);
  });

  it('"e depois?" segue do último evento contado', async () => {
    const r = await pedir(
      'e depois?',
      conversa('o que aconteceu depois da Taverna?', 'Veio Carte floresce e a elfa azul.'),
    );
    expect(r.contexto).toContain('A busca por Apolo no deserto');
    expect(r.contexto).not.toContain('titulo="A Taverna Byron e a Florada"');
  });

  it('avisa quando um nome não existe no material', async () => {
    const r = await pedir('quem é o Zorvath?');
    expect(r.contexto).toContain('não aparecem no material do jogo: Zorvath');
    expect(r.contexto).not.toContain('<evento ');
    expect((await pedir('quem é a Abigail?')).plano.desconhecidos).toEqual([]);
  });

  it('nunca aprende palavras dos arquivos do mestre', () => {
    const b = new BaseConhecimento('persona', [
      { nome: 'mestre/a.md', acesso: 'mestre', conteudo: 'O vilão secreto é Kravoth.' },
      { nome: 'public/b.md', acesso: 'publico', conteudo: 'Texto público.' },
    ]);
    expect(b.vocabulario.tem('Kravoth')).toBe(false);
    expect(b.vocabulario.tem('público')).toBe(true);
  });
});

describe('ficha como contexto', () => {
  it('sabe que "eu" é o personagem da ficha quando ele está na história', async () => {
    const r = await pedir('o que eu fiz na guerra dos porcos?', [], fichaCom({}));
    expect(r.contexto).toContain('personagem nome="Ravi"');
    expect(r.contexto).toContain('Quem pergunta joga com Ravi');
    const outro = await pedir(
      'o que eu fiz na guerra dos porcos?',
      [],
      fichaCom({}, { nome: 'Zeca' }),
    );
    expect(outro.plano.jogador).toBeUndefined();
  });

  it('confere requisitos com os atributos e as posses', () => {
    const f = fichaCom(
      { ENR: [1, 6], CRM: [2, 3], PRE: [1, 2] },
      { habilidades: ['Livro Mágico'] },
    );
    expect(avaliarRequisitos('ENR 6 ou mais', f).situacao).toBe('atende');
    expect(avaliarRequisitos('ENR 6 e PRE 6', f).faltas).toEqual(['faltam 4 de PRE (tem 2 de 6)']);
    expect(avaliarRequisitos('20 FRC', f).situacao).toBe('falta');
    expect(avaliarRequisitos('CRM 6 INT 3', f).situacao).toBe('atende');
    expect(avaliarRequisitos('ENR 6 e CRM menor que 5', f).situacao).toBe('falta');
    expect(avaliarRequisitos('ENR 6, CRM < 7', f).situacao).toBe('atende');
    expect(avaliarRequisitos('ENR 6 e habilidade Livro Magico', f).situacao).toBe('atende');
    expect(avaliarRequisitos('Linhagem Dracônica e ENR 6', f).conferir).toEqual([
      'Linhagem Dracônica',
    ]);
    expect(situacaoNaFicha(null, f)).toBe('');
  });

  it('todos os requisitos do catálogo podem ser lidos', () => {
    const f = fichaCom({});
    for (const h of catalogo.habilidades.todos) {
      if (!h.requisitos) continue;
      const a = avaliarRequisitos(h.requisitos, f);
      for (const c of a.conferir) expect(c).not.toMatch(/\b(?:VIT|DEX|CRM|FRC|INT|RES|PRE|ENR)\b/);
    }
  });

  it('sugere o que a ficha alcança e nunca o que ela já tem', async () => {
    const f = fichaCom({ ENR: [1, 5] }, { habilidades: ['Chamas'] });
    const possiveis = habilidadesPossiveis(catalogo, f);
    expect(possiveis[0]).toContain('cumpre os requisitos');
    expect(possiveis.some((l) => l.includes('"Chamas"'))).toBe(false);
    const r = await pedir('quais habilidades posso aprender?', [], f);
    expect(r.contexto).toContain('que o jogador ainda não tem');
  });

  it('calcula quantos pontos faltam para o próximo bônus, com o múltiplo da classe', async () => {
    const f = fichaCom({ DEX: [2, 4], FRC: [1, 3] });
    expect(pontosAteProximoBonus(f, 'DEX')).toBe(1);
    expect(pontosAteProximoBonus(f, 'FRC')).toBe(2);
    const r = await pedir('onde coloco meus próximos pontos?', [], f);
    expect(r.plano.foco).toBe('regras');
    expect(r.ultima).toContain('DEX 1');
    expect((await pedir('como funciona a aura?', [], f)).ultima).not.toContain('Pontos de base');
  });
});

describe('nomes da ficha sem descrição', () => {
  it('avisa para não deduzir o que fazem', async () => {
    const ficha = fichaCom({}, { habilidades: ['Acorde', 'Sopro Inventado'], efeito: 'Medo' });
    const { contexto } = await pedir('o que minhas habilidades fazem?', [], ficha);
    expect(contexto).toContain('não tem a descrição deles: Sopro Inventado.');
  });

  it('não acrescenta nada quando tudo está no catálogo', async () => {
    const ficha = fichaCom({}, { habilidades: ['Acorde', 'Anulação'], efeito: 'Impulsividade' });
    const { contexto } = await pedir('o que minhas habilidades fazem?', [], ficha);
    expect(contexto).not.toContain('não tem a descrição deles');
    expect(contexto).toContain('anular maldições');
  });
});
