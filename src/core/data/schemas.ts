import { z } from 'zod';

/** Texto obrigatório, sem espaços sobrando nas pontas. */
const texto = z
  .string()
  .min(1)
  .refine((s) => s === s.trim(), 'não pode começar ou terminar com espaço');

const nomeDescricao = z.strictObject({ nome: texto, descricao: texto });

export const auraSchema = nomeDescricao;
export const personalidadeSchema = nomeDescricao;
export const efeitoInicialSchema = nomeDescricao;
export const especieInicialSchema = nomeDescricao;

export const classeInicialSchema = z.strictObject({
  classe: texto,
  habilidade_nome: texto,
  habilidade_descricao: texto,
});

export const tiposEfeito = [
  'Psicológico Ativo',
  'Psicológico Passivo',
  'Doença',
  'Passivo',
  'Efeito Único',
  'Maldição',
] as const;

export const efeitoSchema = z.strictObject({
  id: z.int().positive(),
  nome: texto,
  tipo: z.enum(tiposEfeito),
  // Alguns efeitos ainda não têm descrição escrita; o validador avisa, mas não reprova.
  descricao: texto.or(z.literal('')),
});

export const tiposHabilidade = [
  'LEGADO',
  'ATIVA',
  'PASSIVA',
  'MITO',
  'USO ÚNICO',
  'DESCENDÊNCIA',
] as const;

export const habilidadeSchema = z.strictObject({
  tipo: z.enum(tiposHabilidade),
  nome: texto,
  descricao: texto,
  peculiaridades: texto.nullable(),
  requisitos: texto.nullable(),
});

export const tiposItem = [
  'Arma',
  'Escudo',
  'Vestimenta',
  'Projétil',
  'Item Mágico',
  'Ferramenta',
  'Consumível',
  'Veneno',
  'Item Diverso',
] as const;

export const itemSchema = z.strictObject({
  id: z.int().positive(),
  nome: texto,
  tipo: z.enum(tiposItem),
  subtipo: texto.optional(),
  /** Texto completo do item, como está no documento de itens. */
  descricao: texto,
  bonus: texto.optional(),
  dano: texto.optional(),
  defesa: texto.optional(),
  modificacao: texto.optional(),
  efeito: texto.optional(),
  habilidade: texto.optional(),
  requisitos: texto.optional(),
  distancia: texto.optional(),
  municao: texto.optional(),
  custo: texto.optional(),
  durabilidade: z.int().nonnegative().optional(),
});

export type Aura = z.infer<typeof auraSchema>;
export type Personalidade = z.infer<typeof personalidadeSchema>;
export type EfeitoInicial = z.infer<typeof efeitoInicialSchema>;
export type EspecieInicial = z.infer<typeof especieInicialSchema>;
export type ClasseInicial = z.infer<typeof classeInicialSchema>;
export type Efeito = z.infer<typeof efeitoSchema>;
export type Habilidade = z.infer<typeof habilidadeSchema>;
export type Item = z.infer<typeof itemSchema>;
