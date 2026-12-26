import { useEffect } from 'react'
import { onWake } from './liveness.ts'

export function useWakeLock(isNeeded: boolean) {
  useEffect(() => {
    if (!isNeeded || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let isOver = false
    const hold = async () => {
      if (lock && !lock.released) return
      const next = await navigator.wakeLock.request('screen').catch(() => null)
      if (isOver) void next?.release()
      else lock = next
    }
    void hold()
    const ignoreWake = onWake(() => { void hold() })
    return () => {
      isOver = true
      ignoreWake()
      void lock?.release()
    }
  }, [isNeeded])
}
