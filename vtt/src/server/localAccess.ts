import type { IncomingMessage } from 'node:http'
import os from 'node:os'
import type { NextFunction, Request, Response } from 'express'

type Origin = Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string } }

const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/
const PUBLISHED_PAGE = 'jiukon.github.io'

const listNetworks = () => Object.values(os.networkInterfaces()).flatMap(networks => networks ?? [])

export function listLocalAddresses(): string[] {
  return listNetworks().filter(({ family, internal }) => family === 'IPv4' && !internal).map(({ address }) => address)
}

const isLoopback = (address = '') => LOOPBACK.test(address.trim())

function getHostname(address: string): string {
  try {
    return new URL(address.includes('://') ? address : `http://${address}`).hostname.replace(/^\[|\]$/g, '')
  } catch {
    return ''
  }
}

function isTableHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === PUBLISHED_PAGE || isLoopback(hostname)) return true
  const machine = os.hostname().toLowerCase()
  return hostname === machine || hostname === `${machine}.local` || listNetworks().some(({ address }) => address === hostname)
}

export function isLocalRequest({ headers, socket }: Origin): boolean {
  const forwarded = headers['x-forwarded-for']
  const chain = forwarded ? String(forwarded).split(',') : []
  return [socket.remoteAddress, ...chain].every(isLoopback)
    && [headers.origin, headers.host].every(address => !address || isTableHost(getHostname(address)))
}

export function originOf({ headers, socket }: Origin): string {
  const remote = socket.remoteAddress ?? ''
  const forwarded = headers['x-forwarded-for']
  const address = isLoopback(remote) && forwarded ? String(forwarded).split(',').at(-1)!.trim() : remote
  return address.includes(':') && !address.includes('.') ? address.split(':').slice(0, 4).join(':') : address
}

export function requireLocal(req: Request, res: Response, next: NextFunction) {
  if (isLocalRequest(req)) return next()
  return res.status(403).json({ error: 'Disponível apenas na máquina do Mestre.' })
}
