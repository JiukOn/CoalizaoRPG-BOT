import { useCallback, useState } from 'react'
import { saveToStorage } from '@shared/utils/campaignStorage.js'
import type { Quest } from '../../player/session.ts'

export const QUESTS_KEY = 'vtt_campaign_quests'
export const HANDOUTS_KEY = 'vtt_campaign_handouts'
export const SCENES_KEY = 'vtt_scenes'
export const JOURNAL_KEY = 'vtt_campaign_journal'
export const TIMELINE_KEY = 'vtt_campaign_timeline'

export interface Stored {
  id: string | number
  title: string
}

export function readList<T extends Stored>(key: string): T[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function putRecord<T extends Stored>(records: T[], record: T): T[] {
  return records.some(({ id }) => id === record.id)
    ? records.map(other => (other.id === record.id ? record : other))
    : [...records, record]
}

export function toggleObjective(quest: Quest, objectiveId: string | number): Quest {
  const objectives = (quest.objectives ?? []).map(objective => (
    objective.id === objectiveId ? { ...objective, completed: !objective.completed } : objective
  ))
  const isDone = objectives.length > 0 && objectives.every(({ completed }) => completed)
  const reopened = quest.status === 'completed' ? 'active' : quest.status
  return { ...quest, objectives, status: isDone ? 'completed' : reopened }
}

export function useStoredList<T extends Stored>(key: string, onChange?: (records: T[]) => void) {
  const [records, setRecords] = useState(() => readList<T>(key))

  const replace = useCallback((next: T[]): boolean => {
    if (!saveToStorage(key, next)) return false
    setRecords(next)
    onChange?.(next)
    return true
  }, [key, onChange])

  return { records, replace }
}
