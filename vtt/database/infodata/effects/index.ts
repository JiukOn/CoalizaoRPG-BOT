import type { ContentRecord } from '../record.ts'

type EffectRecord = ContentRecord & { category: string }

export const ALL_EFFECTS = Object.values(import.meta.glob<EffectRecord>('./*.json', { eager: true, import: 'default' }))

const inCategory = (category: string) => ALL_EFFECTS.filter(effect => effect.category === category)

export const BASE_EFFECTS = {
  psicologicosAtivos: inCategory('psicologico_ativo'),
  psicologicosPassivos: inCategory('psicologico_passivo'),
  doencas: inCategory('doenca'),
  condicoes: inCategory('condicao'),
  maldicoes: inCategory('maldicao'),
  efeitosUnicos: inCategory('efeito_unico'),
}
