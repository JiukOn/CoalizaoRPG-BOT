const WINDOW_MS = 60_000
const MAX_TRACKED = 5000

export type AttemptLimit = ReturnType<typeof createAttemptLimit>

export function createAttemptLimit(max: number, now = Date.now) {
  const failures = new Map<string, { count: number, until: number }>()

  const current = (key: string) => {
    const entry = failures.get(key)
    if (entry && entry.until > now()) return entry
    failures.delete(key)
    return null
  }

  return {
    isBlocked: (key: string) => (current(key)?.count ?? 0) >= max,

    fail(key: string) {
      const entry = current(key)
      if (entry) {
        entry.count += 1
        return
      }
      if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value!)
      failures.set(key, { count: 1, until: now() + WINDOW_MS })
    },
  }
}
