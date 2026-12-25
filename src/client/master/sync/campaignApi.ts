import type { CampaignBackup, CampaignChanges } from '../../../protocol/campaign.ts'

const URL = '/api/campaign'
const TOKEN_TIMEOUT_MS = 3000

export class CampaignChangedElsewhere extends Error {}
export class ServerRefused extends Error {}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const password = sessionStorage.getItem('vtp_masterPassword')
  const response = await fetch(`${URL}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(password ? { 'X-Master-Password': encodeURIComponent(password) } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(path === '/token' ? { signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS) } : {}),
  })
  const isJson = response.headers.get('content-type')?.includes('json')
  if (response.status === 409) throw new CampaignChangedElsewhere()
  if ((response.ok && !isJson) || (response.status >= 400 && response.status < 500)) throw new ServerRefused()
  if (!response.ok) throw new Error(`O servidor respondeu ${response.status}.`)
  return response.json() as Promise<T>
}

export const campaignApi = {
  token: async () => (await call<{ token: string | null }>('/token')).token,
  read: () => call<{ token: string, backup: CampaignBackup }>(''),
  replace: async (base: string | null, backup: CampaignBackup) => (await call<{ token: string }>('', 'PUT', { base, backup })).token,
  change: async (changes: CampaignChanges) => (await call<{ token: string }>('', 'PATCH', changes)).token,
  keepCopy: (backup: CampaignBackup) => call('/copies', 'POST', backup),
}

export type CampaignApi = typeof campaignApi
