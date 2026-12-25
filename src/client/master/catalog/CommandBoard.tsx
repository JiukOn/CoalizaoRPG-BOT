import { useState } from 'react'
import { useCampaign } from '@master/context/CampaignContext.jsx'
import { getAttributeBonus } from '@shared/utils/attributeRules.js'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { useRecords } from './records.ts'
import { Section } from './Sheet.tsx'
import styles from './Sheet.module.css'
import board from './CommandBoard.module.css'

const COMMANDS = [
  { id: 'mobilizacao', name: 'Mobilização de Guerra', cost: 3, text: 'Mobiliza tropas e recursos militares. Aumenta a defesa do domínio por 3 turnos de campanha.' },
  { id: 'rede', name: 'Rede de Informação', cost: 2, text: 'Ativa agentes de espionagem. Revela planos e movimentos inimigos na região.' },
  { id: 'tributo', name: 'Tributo Energético', cost: 2, text: 'Convoca energia dos súditos. Recupera ENR do líder e dos aliados próximos.' },
  { id: 'ordem', name: 'Manutenção de Ordem', cost: 1, text: 'Estabiliza o território. Remove 1 efeito de Desordem ou Rebelião.' },
  { id: 'producao', name: 'Esforço de Produção', cost: 3, text: 'Acelera a produção de recursos. Gera suprimentos e equipamentos para a coalizão.' },
  { id: 'edito', name: 'Edito de Celebração', cost: 1, text: 'Proclama festividade. +2 de moral para todos os aliados e remove 1 efeito psicológico.' },
]

const COALITION = [
  ['Formação de Conselho', 'não custa pontos e pede 2 aliados ou mais'],
  ['Poder de Comando Parcial', 'delega 1 ponto a um aliado'],
  ['Unificação', 'todos ganham +1 de moral por 2 turnos'],
  ['Dissidência', 'perde 1 ponto por traição detectada'],
]

interface Entry {
  id: string
  name: string
  cost: number
}

export default function CommandBoard() {
  const { activeCampaign } = useCampaign() as { activeCampaign: { id: number } | null }
  const { records } = useRecords('characters')
  const [leaderId, setLeaderId] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])

  const heroes = (records ?? []).filter(hero => hero.campaignId === (activeCampaign?.id ?? 'coalizao'))
  const leader = heroes.find(hero => String(hero.id) === leaderId)
  const total = leader ? Math.max(0, getAttributeBonus(leader, 'int') + getAttributeBonus(leader, 'crm')) : 0
  const left = Math.max(0, total - entries.reduce((sum, entry) => sum + entry.cost, 0))

  return (
    <div className={styles.sheet}>
      <p className={styles.lead}>Quem lidera um domínio dá ordens com Pontos de Comando: o bônus de INT somado ao bônus de CRM.</p>
      <label>
        <span className="input-label">Líder do domínio</span>
        <select className="input select" value={leaderId} onChange={event => { setLeaderId(event.target.value); setEntries([]) }}>
          <option value="">Escolha um herói</option>
          {heroes.map(hero => <option key={hero.id} value={hero.id}>{getEntityName(hero.name)}, nível {String(hero.level)}</option>)}
        </select>
      </label>
      {leader && (
        <>
          <div className={board.points}>
            <strong>{left}</strong>
            <span>de {total} {total === 1 ? 'ponto disponível' : 'pontos disponíveis'}</span>
            {entries.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => setEntries([])}>Recuperar pontos</button>}
          </div>
          <ul className={board.commands}>
            {COMMANDS.map(command => (
              <li key={command.id}>
                <div><strong>{command.name}</strong><p>{command.text}</p></div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={left < command.cost}
                  aria-label={`Usar ${command.name}`}
                  onClick={() => setEntries(current => [{ id: crypto.randomUUID(), name: command.name, cost: command.cost }, ...current])}
                >
                  {command.cost} {command.cost === 1 ? 'ponto' : 'pontos'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div>
        {entries.length > 0 && (
          <Section title="Ordens dadas" open>
            <ul className={styles.lines}>
              {entries.map(entry => <li key={entry.id}><strong>{entry.name}</strong><span>{entry.cost} PC</span></li>)}
            </ul>
          </Section>
        )}
        <Section title="Regras de coalizão">
          <ul className={styles.lines}>
            {COALITION.map(([name, text]) => <li key={name}><strong>{name}</strong><span>{text}</span></li>)}
          </ul>
        </Section>
      </div>
    </div>
  )
}
