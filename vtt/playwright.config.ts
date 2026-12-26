import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'
import { DISCORD_LINK } from './tests/e2e/discordLink.ts'

const PORT = 3001
const data = mkdtempSync(join(tmpdir(), 'vtt-e2e-'))

writeFileSync(join(data, 'discord.json'), JSON.stringify({ link: DISCORD_LINK, opensInternet: false }))

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  use: {
    actionTimeout: 8_000,
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1400, height: 900 },
    locale: 'pt-BR',
    serviceWorkers: 'block',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  webServer: {
    command: 'npm run build && npm run server',
    url: `http://localhost:${PORT}/api/status`,
    env: { PORT: String(PORT), VTT_DATA_DIR: data },
    reuseExistingServer: false,
  },
})
