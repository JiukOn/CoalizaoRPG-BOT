import type { InternetStatus } from '../protocol/internet.ts'
import type { Internet } from './internet.ts'

export type InternetOrder = 'open' | 'close' | 'status'

export function linkInternet(onChange: (status: InternetStatus) => void): Internet {
  let status: InternetStatus = { state: 'closed' }
  const order = (internet: InternetOrder) => { if (process.connected) process.send!({ internet }) }

  process.on('message', message => {
    status = (message as { internet: InternetStatus }).internet
    onChange(status)
  })
  order('status')

  return {
    status: () => status,
    open: async () => order('open'),
    close: () => order('close'),
  }
}
