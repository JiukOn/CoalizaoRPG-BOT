import { describe, expect, it } from 'vitest'
import { readAppearance } from './appearance.ts'

const stored = (values: Record<string, string>) => ({ getItem: (key: string) => values[key] ?? null })

describe('aparência guardada', () => {
  it('começa escura e com latão', () => {
    expect(readAppearance(stored({}))).toEqual({ theme: 'dark', accent: 'amber' })
  })

  it('lê a escolha e ignora o que não existe', () => {
    expect(readAppearance(stored({ 'vtp-theme': 'light', vtt_accent_color: 'cyan' }))).toEqual({ theme: 'light', accent: 'cyan' })
    expect(readAppearance(stored({ 'vtp-theme': 'azul', vtt_accent_color: 'neon' }))).toEqual({ theme: 'dark', accent: 'amber' })
  })
})
