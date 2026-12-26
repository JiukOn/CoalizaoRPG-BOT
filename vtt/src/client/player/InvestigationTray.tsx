import type { Attribute } from '../../rules/attributes.ts'
import { INVESTIGATIONS } from '../../rules/investigation.ts'

interface Props {
  onInvestigate: (id: string, attribute: Attribute) => void
}

export default function InvestigationTray({ onInvestigate }: Props) {
  return (
    <div className="tray-grid">
      {INVESTIGATIONS.flatMap(kind => kind.attributes.map(attribute => (
        <button key={`${kind.id}-${attribute}`} type="button" className="rail-choice" title={kind.hint} onClick={() => onInvestigate(kind.id, attribute)}>
          <span>{kind.label}<small>1d20 + {attribute.toUpperCase()}</small></span>
        </button>
      )))}
    </div>
  )
}
