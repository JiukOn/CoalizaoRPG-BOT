const TEXT_KEYS = ['pt-br', 'pt_BR', 'pt', 'en-us', 'en_US', 'en', 'name', 'label', 'title', 'text']
const UNNAMED = 'Sem Nome'

const hasText = (value: unknown): value is string | number => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')

export function getI18nText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(getI18nText).filter(Boolean).join(', ')
  if (typeof value !== 'object') return String(value).trim()
  const texts = value as Record<string, unknown>
  const found = [...TEXT_KEYS.map(key => texts[key]), ...Object.values(texts)].find(hasText)
  return found === undefined ? '' : String(found).trim()
}

export function getEntityName(name: unknown): string {
  return getI18nText(name) || UNNAMED
}

export function getEntityInitial(name: unknown): string {
  return getI18nText(name).charAt(0).toUpperCase() || '?'
}

export function simplify(text: unknown): string {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export function readableId(id: string): string {
  const text = id.replaceAll('_', ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}
