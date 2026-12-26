import { getEntityName } from '@shared/utils/entityFormatting.js'
import { getNearDeath, rollNearDeathResistance, setNearDeathCare } from '../../../rules/nearDeath.ts'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import styles from './Combat.module.css'

interface Props {
  being: TableBeing
  onUpdate: UpdateBeing
  onLog: WriteLog
}

export default function NearDeathControls({ being, onUpdate, onLog }: Props) {
  const state = getNearDeath(being)
  if (!state) return null
  const name = getEntityName(being.name)

  const toggleCare = () => {
    onUpdate(being.tableId, { nearDeath: setNearDeathCare(being, !state.cared) })
    onLog(state.cared ? `${name} ficou sem cuidado.` : `${name} está recebendo cuidado dos aliados.`)
  }

  const resist = () => {
    const test = rollNearDeathResistance(being)
    if (!test) return
    onUpdate(being.tableId, { nearDeath: test.nearDeath })
    onLog(`${name}, teste de RES: ${test.roll} + ${test.bonus} = ${test.total}. ${test.resisted ? 'Aguenta até o 4º turno!' : 'Sem um 20, o limite não muda.'}`)
  }

  return (
    <div className={styles.nearDeath}>
      <strong>Quase Morte {state.turns}/{state.limit}{state.atLimit ? ', no limite' : ''}</strong>
      <button type="button" className={`btn btn-sm ${state.cared ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={state.cared} onClick={toggleCare}>{state.cared ? 'Recebendo cuidado' : 'Dar cuidado'}</button>
      {!state.resisted && <button type="button" className="btn btn-secondary btn-sm" onClick={resist}>Teste de RES</button>}
    </div>
  )
}
