import { useEffect, useState } from 'react'
import { saveToStorage } from '@shared/utils/campaignStorage.js'

function read<T>(key: string, initial: T): T {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) as T : initial
  } catch {
    return initial
  }
}

export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState(() => read(key, initial))
  useEffect(() => { saveToStorage(key, value) }, [key, value])
  return [value, setValue] as const
}
