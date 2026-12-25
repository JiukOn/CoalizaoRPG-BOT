import os from 'node:os'

const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/
const PUBLISHED_PAGE = 'jiukon.github.io'

export function isLocalAddress(address) {
  return LOOPBACK.test(String(address || '').trim())
}

function getHostname(address) {
  try {
    return new URL(address.includes('://') ? address : `http://${address}`).hostname.replace(/^\[|\]$/g, '')
  } catch {
    return ''
  }
}

function isTableHost(hostname) {
  if (hostname === 'localhost' || hostname === PUBLISHED_PAGE || isLocalAddress(hostname)) return true
  const machine = os.hostname().toLowerCase()
  if (hostname === machine || hostname === `${machine}.local`) return true
  return Object.values(os.networkInterfaces()).flat().some(net => net?.address === hostname)
}

export function isLocalRequest(req) {
  const { origin, host, 'x-forwarded-for': forwarded } = req.headers
  const chain = forwarded ? String(forwarded).split(',') : []
  return [req.socket.remoteAddress, ...chain].every(isLocalAddress)
    && [origin, host].every(address => !address || isTableHost(getHostname(address)))
}

export function requireLocal(req, res, next) {
  if (isLocalRequest(req)) return next()
  return res.status(403).json({ error: 'Disponível apenas na máquina do Mestre.' })
}
