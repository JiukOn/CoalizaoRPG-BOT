import { useEffect, useMemo, useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { getDay, readTableLog, summarize, TABLE_LOG_EVENT } from './tableLog.ts'
import type { AttackEntry, Summary } from './tableLog.ts'
import styles from './MetricsPage.module.css'

const ATTACKS_SHOWN = 12

function formatDay(day: string): string {
  if (day === getDay(Date.now())) return 'Hoje'
  return new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatAverage(value: number | null): string {
  return value === null ? 'sem rolagens' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

function describeLuck(average: number | null): string {
  if (average === null) return 'Nenhum d20 rolado neste período.'
  if (average >= 12) return 'Acima do esperado. Os dados estão de bom humor.'
  if (average <= 9) return 'Abaixo do esperado. Hora de trocar os dados.'
  return 'Perto do esperado, que é 10,5.'
}

function toReport(title: string, summary: Summary, attacks: AttackEntry[]): string {
  return [
    `# Relatório da mesa: ${title}`,
    '',
    `- Dano total: ${summary.damage}`,
    `- Ataques: ${summary.attacks}, com ${summary.hits} acertos e ${summary.criticals} críticos`,
    `- Média do d20: ${formatAverage(summary.average)} em ${summary.rolls} rolagens`,
    '',
    '| Rodada | Quem atacou | Alvo | Dano |',
    '| :---: | :--- | :--- | :---: |',
    ...attacks.map(attack => `| ${attack.round} | ${attack.who} | ${attack.target} | ${attack.damage} |`),
    '',
  ].join('\n')
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export default function MetricsPage() {
  const [entries, setEntries] = useState(readTableLog)
  const [chosenDay, setChosenDay] = useState('')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    const refresh = () => setEntries(readTableLog())
    window.addEventListener(TABLE_LOG_EVENT, refresh)
    return () => window.removeEventListener(TABLE_LOG_EVENT, refresh)
  }, [])

  const days = useMemo(() => [...new Set(entries.map(entry => getDay(entry.at)))].sort().reverse(), [entries])
  const day = chosenDay || days[0] || ''

  if (!day) {
    return (
      <div className={styles.blank}>
        <Glyph name="d20" size={72} />
        <h2>Ainda não há nada para contar</h2>
        <p>Role dados ou resolva um ataque no mapa. Dano, críticos e a sorte da mesa aparecem aqui na mesma hora.</p>
      </div>
    )
  }

  const shown = day === 'tudo' ? entries : entries.filter(entry => getDay(entry.at) === day)
  const summary = summarize(shown)
  const attacks = shown.filter(entry => entry.kind === 'attack').reverse()
  const title = day === 'tudo' ? 'Todas as sessões' : formatDay(day)
  const highest = summary.strongest[0]?.damage ?? 0

  return (
    <div className={styles.page}>
      <header className={styles.toolbar}>
        <select className="input select" aria-label="Período" value={day} onChange={event => setChosenDay(event.target.value)}>
          {days.map(item => <option key={item} value={item}>{formatDay(item)}</option>)}
          <option value="tudo">Todas as sessões</option>
        </select>
        <button type="button" className="btn btn-secondary" onClick={() => download(`relatorio-${day}.md`, toReport(title, summary, attacks))}>
          <Glyph name="baixar" size={16} /> Baixar relatório
        </button>
      </header>

      <div className={styles.columns}>
        <section>
          <h2>Dano causado</h2>
          <p className={styles.big}>{summary.damage}</p>
          <p>
            {summary.attacks === 0
              ? 'Nenhum ataque neste período.'
              : `${summary.attacks} ${summary.attacks === 1 ? 'ataque' : 'ataques'}, ${summary.hits} com dano e ${summary.criticals} ${summary.criticals === 1 ? 'crítico' : 'críticos'}.`}
          </p>
          {highest > 0 && (
            <ol className={styles.ranking}>
              {summary.strongest.slice(0, 6).map(item => (
                <li key={item.who}>
                  <span>{item.who}</span>
                  <strong>{item.damage}</strong>
                  <i style={{ width: `${(item.damage / highest) * 100}%` }} />
                </li>
              ))}
            </ol>
          )}
        </section>
        <section>
          <h2>Sorte no d20</h2>
          <p className={styles.big}>{summary.average === null ? '0' : formatAverage(summary.average)}</p>
          <p>{describeLuck(summary.average)}</p>
          {summary.rolls > 0 && <p>Média de {summary.rolls} {summary.rolls === 1 ? 'rolagem' : 'rolagens'}.</p>}
        </section>
      </div>

      {attacks.length > 0 && (
        <section>
          <h2>Últimos ataques</h2>
          <ul className={styles.attacks}>
            {(showAll ? attacks : attacks.slice(0, ATTACKS_SHOWN)).map((attack, index) => (
              <li key={`${attack.at}-${index}`}>
                <span>Rodada {attack.round}</span>
                <p><strong>{attack.who}</strong>{attack.target && ` atacou ${attack.target}`}{attack.critical && ', com crítico'}</p>
                <strong>{attack.damage > 0 ? `${attack.damage} de dano` : 'Sem dano'}</strong>
              </li>
            ))}
          </ul>
          {attacks.length > ATTACKS_SHOWN && (
            <button type="button" className="btn btn-ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Mostrar menos' : `Mostrar os ${attacks.length} ataques`}
            </button>
          )}
        </section>
      )}
    </div>
  )
}
