import { fork, type ChildProcess } from 'node:child_process'
import type { InternetStatus } from '../protocol/internet.ts'
import type { Internet } from './internet.ts'
import type { InternetOrder } from './internetLink.ts'
import { log } from './log.ts'

export const FATAL = 2
const RESTART_MS = 1000
const MAX_CRASHES = 5
const CRASH_WINDOW_MS = 60_000

interface Setup {
  program: string
  openInternet: (onChange: (status: InternetStatus) => void) => Internet
  onEnd: (code: number) => void
  opensInternet?: boolean
}

export function superviseServer({ program, openInternet, onEnd, opensInternet = false }: Setup) {
  let child: ChildProcess | null = null
  let restart: ReturnType<typeof setTimeout> | undefined
  let isStopping = false
  let crashes: number[] = []

  const tell = (internet: InternetStatus) => { if (child?.connected) child.send({ internet }, () => {}) }
  const internet = openInternet(tell)

  const obey = ({ internet: order }: { internet: InternetOrder }) => {
    if (order === 'open') void internet.open()
    else if (order === 'close') internet.close()
    else tell(internet.status())
  }

  const end = (code: number) => {
    internet.close()
    onEnd(code)
  }

  const run = () => {
    child = fork(program, { stdio: 'inherit' })
    child.on('message', message => obey(message as { internet: InternetOrder }))
    child.once('exit', code => {
      if (isStopping || code === 0 || code === FATAL) return end(code ?? 0)
      crashes = [...crashes.filter(time => time > Date.now() - CRASH_WINDOW_MS), Date.now()]
      if (crashes.length > MAX_CRASHES) {
        log('error', 'O servidor caiu várias vezes seguidas e não vou insistir. O motivo está na pasta logs/error.')
        return end(1)
      }
      log('warn', 'O servidor caiu. Abrindo a mesa de novo.')
      restart = setTimeout(run, RESTART_MS)
    })
  }

  run()
  if (opensInternet) void internet.open()

  return {
    process: () => child,
    stop() {
      if (isStopping) return
      isStopping = true
      clearTimeout(restart)
      internet.close()
      if (child?.connected) child.disconnect()
      else end(0)
    },
  }
}
