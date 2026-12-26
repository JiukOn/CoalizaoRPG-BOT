const GATEWAY_PORT = '3001'
const DEV_PORT = '5173'

export interface PageAddress {
  protocol: string
  hostname: string
  port: string
}

export interface ServerAddress {
  secure: boolean
  host: string
  port: string
}

function hostedOutsideTheTable(page: PageAddress) {
  return !page.protocol.startsWith('http') || page.hostname.endsWith('.github.io')
}

export function findServer(page: PageAddress): ServerAddress {
  if (hostedOutsideTheTable(page)) return { secure: false, host: 'localhost', port: GATEWAY_PORT }
  if (page.port === DEV_PORT) return { secure: false, host: page.hostname, port: GATEWAY_PORT }
  const secure = page.protocol === 'https:'
  return { secure, host: page.hostname, port: page.port || (secure ? '443' : '80') }
}

export function fileUrl(path: string, socket: string) {
  return new URL(path, socket.replace(/^ws/, 'http')).href
}

export function socketUrl({ secure, host, port }: ServerAddress) {
  const standard = port === (secure ? '443' : '80')
  return `${secure ? 'wss' : 'ws'}://${host}${standard || !port ? '' : `:${port}`}`
}
