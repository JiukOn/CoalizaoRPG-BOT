export type Theme = 'dark' | 'light'

export interface Appearance {
  theme: Theme
  accent: string
}

export const ACCENTS = [
  { id: 'amber', name: 'Latão', color: '#dcb765' },
  { id: 'cyan', name: 'Verdete', color: '#7cc2ab' },
  { id: 'crimson', name: 'Vermelhão', color: '#e4573d' },
  { id: 'emerald', name: 'Musgo', color: '#9bbf74' },
  { id: 'violet', name: 'Malva', color: '#b98ba6' },
] as const

const THEME_KEY = 'vtp-theme'
const ACCENT_KEY = 'vtt_accent_color'

export function readAppearance(storage: Pick<Storage, 'getItem'>): Appearance {
  const accent = storage.getItem(ACCENT_KEY)
  return {
    theme: storage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark',
    accent: ACCENTS.find(({ id }) => id === accent)?.id ?? ACCENTS[0].id,
  }
}

export function applyAppearance({ theme, accent }: Appearance) {
  document.documentElement.dataset.theme = theme
  document.documentElement.dataset.accent = accent
}

export function restoreAppearance() {
  applyAppearance(readAppearance(localStorage))
}

export function saveAppearance(appearance: Appearance) {
  localStorage.setItem(THEME_KEY, appearance.theme)
  localStorage.setItem(ACCENT_KEY, appearance.accent)
  applyAppearance(appearance)
}
