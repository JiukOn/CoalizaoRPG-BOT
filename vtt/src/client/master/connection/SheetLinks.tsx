import { chaveDe, nomeDoCampo, type Valor } from '@coalizao/compartilhado/ficha.ts'
import type { FichaLigada, FichasDoBot } from '@coalizao/compartilhado/mensagens.ts'
import { useState } from 'react'
import { useRecords } from '../catalog/records.ts'
import { getHeroName } from '../sheets/heroSheet.ts'
import styles from './ServerPage.module.css'
import { useServer } from './useServer.ts'

type Side = 'planilha' | 'vtt'

const show = (value: Valor) => (value === null || value === '' ? 'vazio' : String(value))

function describe({ problema, duvidas }: FichaLigada): string {
  if (problema) return problema
  if (duvidas.length === 0) return 'Trocando mudanças sozinha.'
  return duvidas.length === 1 ? '1 diferença para você decidir.' : `${duvidas.length} diferenças para você decidir.`
}

function LinkedSheet({ sheet }: { sheet: FichaLigada }) {
  const { sendSheet } = useServer()
  const { heroi, nome, aba, duvidas, recusas } = sheet
  const decide = (fields: string[], side: Side) => sendSheet({ type: 'bot_ficha_decidir', heroi, escolhas: Object.fromEntries(fields.map(field => [field, side])) })
  const all = duvidas.map(({ campo }) => campo)

  return (
    <li>
      <h3>{nome}{chaveDe(nome) !== chaveDe(aba) && ` e a aba ${aba}`}</h3>
      <p role="status">{describe(sheet)}</p>
      {duvidas.length > 0 && (
        <>
          <p>Escolha o valor que vale. O outro lado recebe uma cópia dele. Dá para decidir um por um e deixar o resto para os botões.</p>
          <div className={styles.buttons}>
            <button type="button" className="btn btn-secondary" onClick={() => decide(all, 'planilha')}>Usar tudo da planilha</button>
            <button type="button" className="btn btn-secondary" onClick={() => decide(all, 'vtt')}>Usar tudo do VTT</button>
          </div>
          <table className={styles.choices}>
            <thead><tr><th>Campo</th><th>Planilha</th><th>VTT</th></tr></thead>
            <tbody>
              {duvidas.map(({ campo, planilha, vtt }) => {
                const field = nomeDoCampo(campo, planilha ?? vtt)
                return (
                  <tr key={campo}>
                    <th scope="row">{field}</th>
                    {([['planilha', planilha, 'da planilha'], ['vtt', vtt, 'do VTT']] as const).map(([side, value, from]) => (
                      <td key={side}>
                        <button type="button" className="btn btn-secondary" aria-label={`${field}: usar o valor ${from}, ${show(value)}`} onClick={() => decide([campo], side)}>{show(value)}</button>
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {recusas.length > 0 && (
        <ul className={styles.help}>
          {recusas.map(({ campo, valor, lado, motivo }) => (
            <li key={campo}>{nomeDoCampo(campo, valor)}: não consegui pôr “{show(valor)}” {lado === 'vtt' ? 'no VTT' : 'na planilha'}. {motivo}</li>
          ))}
        </ul>
      )}
      <div className={styles.buttons}>
        <button type="button" className="btn btn-ghost" aria-label={`Desligar a ficha de ${nome}`} onClick={() => sendSheet({ type: 'bot_ficha_desligar', heroi })}>Desligar ficha</button>
      </div>
    </li>
  )
}

function LinkForm({ sheets }: { sheets: FichasDoBot }) {
  const { sendSheet } = useServer()
  const { records } = useRecords('characters')
  const [heroId, setHeroId] = useState('')
  const [tab, setTab] = useState('')
  const heroes = (records ?? [])
    .map(hero => ({ id: String(hero.id), name: getHeroName(hero) }))
    .filter(({ id }) => !sheets.ligadas.some(({ heroi }) => heroi === id))
  const free = sheets.abas.filter(name => !sheets.ligadas.some(({ aba }) => aba === name))
  const hero = heroes.find(({ id }) => id === heroId)
  const suggest = (name: string) => free.find(option => chaveDe(option) === chaveDe(name))
    ?? free.find(option => chaveDe(name).startsWith(`${chaveDe(option)} `) || chaveDe(option).startsWith(`${chaveDe(name)} `))
    ?? ''

  if (sheets.abas.length === 0) return <p>O bot não achou nenhuma ficha. Confira a planilha com /configurar, no Discord.</p>
  if (heroes.length === 0 || free.length === 0) return null

  return (
    <form
      className={styles.link}
      onSubmit={event => {
        event.preventDefault()
        if (!hero || !tab) return
        sendSheet({ type: 'bot_ficha_ligar', heroi: hero.id, nome: hero.name, aba: tab })
        setHeroId('')
        setTab('')
      }}
    >
      <label>
        <span className="input-label">Herói do VTT</span>
        <select className="input select" value={hero ? heroId : ''} onChange={event => { setHeroId(event.target.value); setTab(suggest(heroes.find(({ id }) => id === event.target.value)?.name ?? '')) }}>
          <option value="">Escolha</option>
          {heroes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label>
        <span className="input-label">Aba da planilha</span>
        <select className="input select" value={free.includes(tab) ? tab : ''} onChange={event => setTab(event.target.value)}>
          <option value="">Escolha</option>
          {free.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <button type="submit" className="btn btn-primary" disabled={!hero || !free.includes(tab)}>Ligar ficha</button>
    </form>
  )
}

export default function SheetLinks() {
  const { discord, sheets } = useServer()
  if (!discord.isPaired) return null

  return (
    <section>
      <h2>Fichas da planilha</h2>
      {!sheets ? <p>As fichas aparecem aqui quando o bot entrar na mesa.</p> : (
        <>
          <p>Ligue cada herói à aba dele. É assim que você decide qual herói cada conta do Discord usa quando os nomes são diferentes. Depois disso, o que mudar na planilha, no Discord ou no VTT aparece nos outros em alguns segundos. A planilha só muda depois que você ligar a ficha e decidir as diferenças do começo.</p>
          {sheets.ligadas.length > 0 && <ul className={styles.sheets}>{sheets.ligadas.map(sheet => <LinkedSheet key={sheet.heroi} sheet={sheet} />)}</ul>}
          <LinkForm sheets={sheets} />
        </>
      )}
    </section>
  )
}
