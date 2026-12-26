export interface Dialogue {
  speakerName: string
  speakerAvatar?: string | null
  speakerRole?: string
  text: string
  emotion?: string
}

const SHORTEST_MS = 8000
const NOTICE_MS = 3000
const MS_PER_LETTER = 75

export const getReadingTime = (text: string) => Math.max(SHORTEST_MS, NOTICE_MS + text.length * MS_PER_LETTER)
