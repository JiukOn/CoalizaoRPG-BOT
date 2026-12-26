interface Report {
  message: string
  stack?: string
  source?: string
  timestamp: string
}

const ADDRESS = '/api/save-error-log'
const STORAGE_KEY = 'vtt_error_log'
const LIMIT = 50
const SEND_EVERY_MS = 30_000
const IGNORED = ['chrome-extension://', 'moz-extension://', 'spa-maker', 'cuponomia', 'Access to storage is not allowed', 'ResizeObserver loop']
const LONGEST = { message: 4000, stack: 8000, source: 1000 }

let reports: Report[] = []
let tableCode = ''

export const reportToTable = (code: string) => { tableCode = code }

function keep() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reports))
  } catch {
    reports = reports.slice(-LIMIT)
  }
}

function add(message: string, stack?: string, source?: string) {
  if (IGNORED.some(text => `${message} ${source} ${stack}`.includes(text))) return
  reports = [...reports, {
    message: message.slice(0, LONGEST.message),
    stack: stack?.slice(0, LONGEST.stack),
    source: source?.slice(0, LONGEST.source),
    timestamp: new Date().toISOString(),
  }].slice(-LIMIT)
  keep()
}

const pack = () => new Blob([JSON.stringify({ code: tableCode, errors: reports })], { type: 'application/json' })

async function sendReports() {
  if (reports.length === 0) return
  const sent = reports
  const { ok, status } = await fetch(ADDRESS, { method: 'POST', body: pack() }).catch(() => ({ ok: false, status: 0 }))
  if (!ok && status !== 400) return
  reports = reports.filter(report => !sent.includes(report))
  keep()
}

function readKept(): Report[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(kept) ? kept : []
  } catch {
    return []
  }
}

const describe = (value: unknown) => {
  if (value instanceof Error) return value.message
  return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value)
}

export function watchErrors() {
  reports = readKept()

  window.addEventListener('error', ({ message, filename, lineno, colno, error }) => {
    if (message) add(message, error instanceof Error ? error.stack : undefined, `${filename}:${lineno}:${colno}`)
  })
  window.addEventListener('unhandledrejection', ({ reason }) => add(describe(reason), reason instanceof Error ? reason.stack : undefined))

  const print = console.error.bind(console)
  console.error = (...values: unknown[]) => {
    print(...values)
    add(values.map(describe).join(' '), values.find(value => value instanceof Error)?.stack)
  }

  setInterval(() => { void sendReports() }, SEND_EVERY_MS)
  window.addEventListener('pagehide', () => { if (reports.length > 0) navigator.sendBeacon(ADDRESS, pack()) })
}
