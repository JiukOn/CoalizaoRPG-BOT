import { useState } from 'react'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import type { Entity } from '../../rules/entity.ts'
import { STEALTH_MODES, VISIBLE, rollPerception, rollStealth } from '../../rules/stealth.ts'

type TableEntity = Entity & { tableId: number; name: string | object }

interface Props {
  entity: TableEntity
  others: TableEntity[]
  onUpdate: (id: number, changes: Partial<Entity>) => void
  onLog: (message: string) => void
}

export default function StealthControls({ entity, others, onUpdate, onLog }: Props) {
  const [mode, setMode] = useState<string>(entity.stealth?.mode ?? STEALTH_MODES[0].id)
  const [observerId, setObserverId] = useState('')
  const { stealth } = entity
  const name = getEntityName(entity.name)
  const observers = others.filter(other => other.tableId !== entity.tableId)
  const observer = observers.find(other => String(other.tableId) === observerId)

  function test() {
    const result = rollStealth(entity, mode)
    onUpdate(entity.tableId, { stealth: result.stealth })
    onLog([`${name}. ${result.message}`, ...result.notes].join(' '))
  }

  function reveal(message: string) {
    onUpdate(entity.tableId, { stealth: VISIBLE })
    onLog(message)
  }

  function perceive() {
    if (!observer) return
    const { total, score, noticed } = rollPerception(observer, entity)
    const text = `${getEntityName(observer.name)} procura ${name}: percepção ${total} contra furtividade ${score}.`
    if (noticed) reveal(`${text} Encontrou.`)
    else onLog(`${text} Não encontrou.`)
  }

  return (
    <div className="flex items-center gap-sm" style={{ flexWrap: 'wrap' }}>
      {stealth?.active && (
        <strong>
          {stealth.level === 'partial' ? 'Parcialmente oculto' : 'Oculto'} ({stealth.score})
          {stealth.needsRetest ? ', precisa rolar de novo' : ''}
        </strong>
      )}
      <select className="input select" style={{ width: 'auto' }} aria-label={`Modo de furtividade de ${name}`} value={mode} onChange={event => setMode(event.target.value)}>
        {STEALTH_MODES.map(option => <option key={option.id} value={option.id}>{option.label} ({option.attribute.toUpperCase()})</option>)}
      </select>
      <button type="button" className="btn btn-secondary btn-sm" onClick={test}>
        {stealth?.active ? 'Rolar de novo' : 'Ficar furtivo'}
      </button>
      {stealth?.active && (
        <>
          <select className="input select" style={{ width: 'auto' }} aria-label={`Quem procura ${name}`} value={observerId} onChange={event => setObserverId(event.target.value)}>
            <option value="">Quem procura</option>
            {observers.map(other => <option key={other.tableId} value={other.tableId}>{getEntityName(other.name)}</option>)}
          </select>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!observer} onClick={perceive}>Testar percepção</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => reveal(`${name} deixou a furtividade.`)}>Revelar</button>
        </>
      )}
    </div>
  )
}
