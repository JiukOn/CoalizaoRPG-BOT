export interface SessionRecord {
  sessionNumber: number
  title: string
  date: string
  content: string
  events: string[]
}

export const BASE_SESSIONS = Object.values(import.meta.glob<SessionRecord>('./*.json', { eager: true, import: 'default' }))
