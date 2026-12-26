import { z } from 'zod'

export const APP_ID = 'vtt-coalizao'
export const FORMAT = 2

const record = z.record(z.string(), z.unknown())
export const recordsSchema = z.array(record)

export const campaignBackupSchema = z.object({
  app: z.literal(APP_ID),
  format: z.literal(FORMAT),
  exportedAt: z.string(),
  tables: z.record(z.string(), recordsSchema),
  storage: z.record(z.string(), z.string()),
})

const base = z.string().nullable()

export const replaceCampaignSchema = z.object({ base, backup: campaignBackupSchema })

export const campaignChangesSchema = z.object({
  base,
  put: z.record(z.string(), recordsSchema),
  remove: z.record(z.string(), z.array(z.union([z.string(), z.number()]))),
  storage: z.record(z.string(), z.string().nullable()),
})

export type CampaignBackup = z.infer<typeof campaignBackupSchema>
export type CampaignChanges = z.infer<typeof campaignChangesSchema>
