import type { NextFunction, Request, Response } from 'express'
import { createAttemptLimit } from './attempts.ts'
import { isLocalRequest, originOf } from './localAccess.ts'

const MAX_CODES = 20
const MAX_LOGINS = 5
const MAX_LOGINS_FROM_ALL = 20
const MAX_MASTER_PASSWORDS = 10

type Verdict = 'ok' | 'wrong' | 'blocked'

export type Access = ReturnType<typeof createAccess>

export function createAccess(masterPassword: string | null) {
  const codes = createAttemptLimit(MAX_CODES)
  const logins = createAttemptLimit(MAX_LOGINS)
  const loginsFromAll = createAttemptLimit(MAX_LOGINS_FROM_ALL)
  const masterPasswords = createAttemptLimit(MAX_MASTER_PASSWORDS)

  const judge = (isRight: boolean, checks: [typeof codes, string][]): Verdict => {
    if (checks.some(([limit, key]) => limit.isBlocked(key))) return 'blocked'
    if (isRight) return 'ok'
    for (const [limit, key] of checks) limit.fail(key)
    return 'wrong'
  }

  const access = {
    hasMasterPassword: masterPassword !== null,

    tryCode: (origin: string, isRight: boolean) => judge(isRight, [[codes, origin]]),

    isLoginBlocked: (origin: string, user: string) => logins.isBlocked(`${origin} ${user}`) || loginsFromAll.isBlocked(user),

    failLogin(origin: string, user: string) {
      logins.fail(`${origin} ${user}`)
      loginsFromAll.fail(user)
    },

    tryMasterPassword(origin: string, password: string | undefined): Verdict {
      if (masterPassword === null || !password) return 'wrong'
      return judge(password === masterPassword, [[masterPasswords, origin]])
    },

    requireMaster(req: Request, res: Response, next: NextFunction) {
      if (isLocalRequest(req)) return next()
      const password = req.headers['x-master-password']
      const verdict = access.tryMasterPassword(originOf(req), typeof password === 'string' ? readPassword(password) : undefined)
      if (verdict === 'ok') return next()
      if (verdict === 'blocked') return res.status(429).json({ error: 'Muitas tentativas. Espere um minuto.' })
      return res.status(403).json({ error: 'Só o Mestre pode fazer isso.' })
    },
  }

  return access
}

function readPassword(header: string): string | undefined {
  try {
    return decodeURIComponent(header)
  } catch {
    return undefined
  }
}
