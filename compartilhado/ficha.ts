export type Valor = string | number | null;
export type Campos = Record<string, Valor>;

export interface Mudanca {
  campo: string;
  de: Valor;
  para: Valor;
}

export const SIGLAS = ['VIT', 'DEX', 'CRM', 'FRC', 'INT', 'RES', 'PRE', 'ENR'] as const;
export const ESPACOS_DO_CORPO = {
  cabeca: 'Cabeça',
  rosto: 'Rosto',
  pescoco: 'Pescoço',
  corpo: 'Corpo',
  maoDireita: 'Mão direita',
  maoEsquerda: 'Mão esquerda',
  acessorioMaos: 'Acessório das mãos',
  perna: 'Pernas',
  pe: 'Pés',
} as const;
export type EspacoDoCorpo = keyof typeof ESPACOS_DO_CORPO;

export const ANOTACOES = {
  apelido: 'Apelido',
  altura: 'Altura',
  aniversario: 'Aniversário',
  guilda: 'Guilda',
  efeito: 'Efeito',
  observacao: 'Observação',
} as const;

export const MAX_HISTORIA = 2000;

const NOMES: Record<string, string> = {
  ...ANOTACOES,
  idade: 'Idade',
  nivel: 'Nível',
  xp: 'XP',
  dinheiro: 'Dinheiro',
  especie: 'Espécie',
  personalidade: 'Personalidade',
  aura: 'Aura',
  classe: 'Classe',
  fraseDeEfeito: 'Frase de efeito',
  historia: 'História',
  tendencias: 'Tendências',
  legado: 'Habilidade Legado',
};
const NOME_COLUNA: Record<string, string> = {
  multiplo: 'múltiplo',
  base: 'base',
  ajuste: 'ajuste',
};
const PREFIXO_AURA = /^aura (?:do\(a\)|do|da|de|dos|das) /;

export function chaveDe(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const chaveDaAura = (texto: string): string => chaveDe(texto).replace(PREFIXO_AURA, '');

export const chaveDaClasse = (texto: string): string => chaveDe(texto).replace(/[oa]$/, '');

export function separarLista(texto: string): string[] {
  return texto
    .split(/[,;]/)
    .map((parte) => parte.trim())
    .filter((parte) => parte !== '');
}

export function lerItem(texto: string): { nome: string; quantidade: number } {
  const m = /^(.*\S)\s*\((\d+)\)$/.exec(texto);
  if (m?.[1] && m[2]) return { nome: m[1], quantidade: Number(m[2]) };
  return { nome: texto, quantidade: 1 };
}

export function escreverItem(nome: string, quantidade: number): string {
  if (quantidade === 1 && lerItem(nome).nome === nome) return nome;
  return `${nome} (${quantidade})`;
}

export const campoDoItem = (nome: string): string => `item.${chaveDe(nome)}`;
export const campoDaHabilidade = (nome: string): string => `habilidade.${chaveDe(nome)}`;
export const ehDeLista = (campo: string): boolean => /^(item|habilidade)\./.test(campo);

export function nomeDoCampo(campo: string, valor?: Valor): string {
  const [grupo = '', parte = '', coluna = ''] = campo.split('.');
  if (grupo === 'atributo') return `${parte}, ${NOME_COLUNA[coluna] ?? coluna}`;
  if (grupo === 'corpo') return ESPACOS_DO_CORPO[parte as EspacoDoCorpo];
  if (grupo === 'item') {
    return `Item ${typeof valor === 'string' ? lerItem(valor).nome : campo.slice(5)}`;
  }
  if (grupo === 'habilidade') return `Habilidade ${valor ?? campo.slice(11)}`;
  return NOMES[campo] ?? campo;
}

export function mesmoValor(campo: string, a: Valor, b: Valor): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a === 'number' || typeof b === 'number') return Math.abs(Number(a) - Number(b)) < 1e-6;
  if (campo.startsWith('item.')) return lerItem(a).quantidade === lerItem(b).quantidade;
  if (campo === 'aura') return chaveDaAura(a) === chaveDaAura(b);
  if (campo === 'classe') return chaveDaClasse(a) === chaveDaClasse(b);
  if (campo === 'tendencias') {
    const ordenar = (t: string) => separarLista(chaveDe(t)).sort().join();
    return ordenar(a) === ordenar(b);
  }
  if (campo === 'historia' || campo === 'fraseDeEfeito' || campo in ANOTACOES) {
    return a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
  }
  return chaveDe(a) === chaveDe(b);
}
