const TICK_MS = 3000
const SLEPT_MS = 10_000
const QUIET_MS = 8000
const DEAD_MS = 16_000
const WAKE_GRACE_MS = 5000

export function onWake(wake: () => void) {
  const look = () => { if (document.visibilityState === 'visible') wake() }
  document.addEventListener('visibilitychange', look)
  window.addEventListener('online', look)
  return () => {
    document.removeEventListener('visibilitychange', look)
    window.removeEventListener('online', look)
  }
}

export function watchLiveness(ws: WebSocket, onDead: () => void) {
  let heardAt = Date.now()
  let tickedAt = Date.now()

  const ping = () => { if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}') }
  const hear = () => { heardAt = Date.now() }
  const wake = () => {
    heardAt = Math.max(heardAt, Date.now() - DEAD_MS + WAKE_GRACE_MS)
    ping()
  }
  const tick = () => {
    const now = Date.now()
    const hasSlept = now - tickedAt > SLEPT_MS
    tickedAt = now
    if (hasSlept) return wake()
    if (document.visibilityState !== 'visible') return
    if (now - heardAt > DEAD_MS) {
      stop()
      onDead()
    } else if (now - heardAt > QUIET_MS) ping()
  }
  const timer = setInterval(tick, TICK_MS)
  const ignoreWake = onWake(wake)
  ws.addEventListener('message', hear)

  const stop = () => {
    clearInterval(timer)
    ignoreWake()
    ws.removeEventListener('message', hear)
  }
  return stop
}
