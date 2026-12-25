import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getNearDeath, rollNearDeathResistance, setNearDeathCare } from '@shared/utils/nearDeath.js'

export default function NearDeathControls({ entity, onLogEntry, onUpdateEntity }) {
  const state = getNearDeath(entity)
  if (!state) return null

  const id = entity.tableId || entity.id
  const name = getEntityName(entity.name)

  const toggleCare = () => {
    onUpdateEntity?.(id, { nearDeath: setNearDeathCare(entity, !state.cared) })
    onLogEntry?.(state.cared ? `💀 ${name} ficou sem cuidado.` : `🩹 ${name} está recebendo cuidado dos aliados.`)
  }

  const rollResistance = () => {
    const result = rollNearDeathResistance(entity)
    onUpdateEntity?.(id, { nearDeath: result.nearDeath })
    onLogEntry?.(
      `🎲 ${name}, teste de RES: ${result.roll} + ${result.bonus} = ${result.total}. ` +
      (result.resisted ? 'Aguenta até o 4º turno!' : 'Sem um 20, o limite não muda.')
    )
  }

  return (
    <div style={{ marginTop: 5, paddingLeft: 28, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: '0.72rem' }}>
      <span style={{ color: '#F87171', fontWeight: 700 }}>
        💀 Quase Morte {state.turns}/{state.limit}{state.atLimit ? ' · no limite' : ''}
      </span>
      <button className={`btn btn-xs ${state.cared ? 'btn-primary' : 'btn-ghost'}`} onClick={toggleCare}>
        {state.cared ? 'Recebendo cuidado' : 'Dar cuidado'}
      </button>
      {!state.resisted && (
        <button className="btn btn-xs btn-ghost" onClick={rollResistance}>Teste de RES</button>
      )}
    </div>
  )
}
