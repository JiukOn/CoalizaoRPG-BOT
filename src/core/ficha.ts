import type { Atributo } from './atributos.ts';

export interface ValorAtributo {
  multiplo: number;
  base: number;
  mais: number;
  menos: number;
  final: number;
  bonus: number;
}

export interface Equipamento {
  nome: string;
  atributo: string | null;
  caracteristica: string | null;
}

export interface ItemInventario {
  /** Texto como está na planilha, ex.: "Peixes (12)". */
  texto: string;
  /** Nome sem a quantidade, ex.: "Peixes". */
  nome: string;
  quantidade: number;
}

export interface Xp {
  atual: number;
  /** XP necessário para o próximo nível, quando a planilha informa ("22/120"). */
  proximo: number | null;
}

/** Dados de um personagem (bloco principal ou bloco extra de uma aba). */
export interface Personagem {
  nome: string | null;
  idade: number | null;
  nivel: number | null;
  xp: Xp | null;
  dinheiro: number | null;
  especie: string | null;
  personalidade: string | null;
  fraseDeEfeito: string | null;
  aura: string | null;
  guilda: string | null;
  historia: string | null;
  tendencias: string | null;
  observacao: string | null;
  classe: string | null;
  atributos: Record<Atributo, ValorAtributo>;
  /** Habilidade Legado (primeira da lista), se preenchida. */
  legado: string | null;
  /** Demais habilidades, na ordem da planilha. */
  habilidades: string[];
  equipamento: Partial<Record<string, Equipamento>>;
  inventario: ItemInventario[];
}

/** Ficha completa de uma aba. */
export interface Ficha extends Personagem {
  /** Nome da aba na planilha. */
  aba: string;
  apelido: string | null;
  altura: string | null;
  aniversario: string | null;
  efeito: string | null;
  /** Personagens dos blocos extras que estão preenchidos. */
  extras: Personagem[];
  /** Diferenças de layout ou valores que não puderam ser lidos. */
  avisos: string[];
}
