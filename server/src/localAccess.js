const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/

export function isLocalAddress(address) {
  return LOOPBACK.test(String(address || '').trim())
}

export function isLocalRequest(req) {
  const forwarded = req.headers['x-forwarded-for']
  const chain = forwarded ? String(forwarded).split(',') : []
  return [req.socket.remoteAddress, ...chain].every(isLocalAddress)
}

export function requireLocal(req, res, next) {
  if (isLocalRequest(req)) return next()
  return res.status(403).json({ error: 'Disponível apenas na máquina do Mestre.' })
}
