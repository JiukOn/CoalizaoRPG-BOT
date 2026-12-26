import { Glyph } from './Glyph.tsx'
import { usePanels } from './usePanels.ts'

interface Props {
  id: string
  icon: string
  label: string
  badge?: number
}

const BADGE_LIMIT = 99

export default function DockButton({ id, icon, label, badge = 0 }: Props) {
  const { modeOf, toggle } = usePanels()
  const mode = modeOf(id)
  return (
    <button type="button" className={`dock-button ${mode === 'closed' ? '' : 'is-on'}`} aria-pressed={mode === 'open'} onClick={() => toggle(id)}>
      <Glyph name={icon} size={22} />
      <span>{label}</span>
      {badge > 0 && <b className="dock-badge">{badge > BADGE_LIMIT ? `${BADGE_LIMIT}+` : badge}</b>}
    </button>
  )
}
