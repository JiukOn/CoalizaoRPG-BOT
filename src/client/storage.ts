export const STORAGE_FULL_EVENT = 'vtt:storage_full'

export function saveToStorage(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (error) {
    console.error(`Não foi possível guardar ${key}:`, error)
    window.dispatchEvent(new CustomEvent(STORAGE_FULL_EVENT))
    return false
  }
}
