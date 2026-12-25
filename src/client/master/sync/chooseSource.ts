export interface CampaignPlace {
  server: string | null
  synced: string | null
  pending: boolean
  fresh: boolean
}

export type CampaignSource = 'same' | 'browser' | 'server' | 'ask'

export function chooseSource({ server, synced, pending, fresh }: CampaignPlace): CampaignSource {
  if (server === null) return 'browser'
  if (fresh) return 'server'
  if (server === synced) return pending ? 'browser' : 'same'
  return synced !== null && !pending ? 'server' : 'ask'
}
