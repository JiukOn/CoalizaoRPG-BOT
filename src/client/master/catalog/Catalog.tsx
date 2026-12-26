import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { useLocalStorage } from '../../useLocalStorage.ts'
import { matchesText } from './labels.ts'
import type { CatalogRecord } from './records.ts'
import styles from './Catalog.module.css'

export interface Grouping {
  id: string
  label: string
  getGroup: (record: CatalogRecord) => string
  order?: string[]
}

export interface SidePage {
  id: string
  label: string
  icon: string
  content: ReactNode
}

interface Props {
  id: string
  noun: [string, string]
  records: CatalogRecord[] | null
  groupings?: Grouping[]
  sidePages?: SidePage[]
  initialPage?: string
  startClosed?: boolean
  large?: boolean
  actions?: ReactNode
  emptyText: string
  getSummary: (record: CatalogRecord) => string
  getSubtitle?: (record: CatalogRecord) => string
  getSearchText?: (record: CatalogRecord) => unknown[]
  compare?: (a: CatalogRecord, b: CatalogRecord) => number
  renderMark: (record: CatalogRecord, size: number) => ReactNode
  renderHint?: (record: CatalogRecord) => ReactNode
  renderActions?: (record: CatalogRecord) => ReactNode
  renderDetail: (record: CatalogRecord) => ReactNode
  onContextMenu?: (event: MouseEvent, record: CatalogRecord) => void
}

const ALPHABETICAL: Grouping = { id: 'nome', label: 'Ordem alfabética', getGroup: () => '' }

function compareNames(a: CatalogRecord, b: CatalogRecord): number {
  return getEntityName(a.name).localeCompare(getEntityName(b.name), 'pt-BR')
}

function groupRecords(records: CatalogRecord[], grouping: Grouping): [string, CatalogRecord[]][] {
  const groups = new Map<string, CatalogRecord[]>()
  for (const record of records) {
    const label = grouping.getGroup(record)
    groups.set(label, [...(groups.get(label) ?? []), record])
  }
  const rank = (label: string) => {
    const index = grouping.order?.indexOf(label) ?? -1
    return index < 0 ? Number.MAX_SAFE_INTEGER : index
  }
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'pt-BR', { numeric: true }))
}

export default function Catalog(props: Props) {
  const { id, noun, records, groupings = [], sidePages = [], startClosed = false, large = false, getSummary } = props
  const options = [...groupings, ALPHABETICAL]
  const [groupingId, setGroupingId] = useLocalStorage(`vtt_catalog_${id}_group`, options[0]?.id ?? 'nome')
  const [toggled, setToggled] = useLocalStorage<string[]>(`vtt_catalog_${id}_toggled`, [])
  const [query, setQuery] = useState('')
  const [opened, setOpened] = useState<{ record?: string | number, page?: string }>({ page: props.initialPage })
  const detail = useRef<HTMLElement>(null)

  const grouping = options.find(option => option.id === groupingId) ?? ALPHABETICAL
  const record = records?.find(item => item.id === opened.record)
  const page = sidePages.find(item => item.id === opened.page)
  const isOpen = Boolean(record || page)

  const visible = useMemo(() => (records ?? [])
    .filter(item => matchesText(query, item.name, item.description, ...(props.getSearchText?.(item) ?? [])))
    .sort(props.compare ?? compareNames), [records, query, props])
  const groups = groupRecords(visible, grouping)
  const closedByDefault = startClosed && groups.length > 1

  useEffect(() => {
    detail.current?.scrollTo(0, 0)
  }, [opened])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.modal-backdrop')) setOpened({})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen])

  function isGroupOpen(label: string, index: number): boolean {
    if (!label || query.trim()) return true
    return (toggled as string[]).includes(`${grouping.id}:${label}`) === (closedByDefault && index > 0)
  }

  function toggleGroup(label: string) {
    const key = `${grouping.id}:${label}`
    setToggled((current: string[]) => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
  }

  return (
    <div className={`${styles.catalog} ${isOpen ? styles.split : ''}`}>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Glyph name="buscar" size={18} />
          <input
            className="input"
            type="search"
            value={query}
            placeholder={records ? `Buscar em ${records.length} ${records.length === 1 ? noun[0] : noun[1]}` : 'Buscar'}
            aria-label={`Buscar ${noun[1]}`}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        {groupings.length > 0 && (
          <select
            className={`input select ${styles.grouping}`}
            aria-label="Organizar por"
            value={grouping.id}
            onChange={event => setGroupingId(event.target.value)}
          >
            {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        )}
        <div className={styles.actions}>
          {sidePages.map(item => (
            <button
              key={item.id}
              type="button"
              className={`btn btn-ghost ${page?.id === item.id ? 'active' : ''}`}
              aria-pressed={page?.id === item.id}
              onClick={() => setOpened(page?.id === item.id ? {} : { page: item.id })}
            >
              <Glyph name={item.icon} size={18} /> {item.label}
            </button>
          ))}
          {props.actions}
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.index}>
          {records === null && <p className={styles.empty}>Abrindo o catálogo…</p>}
          {records !== null && visible.length === 0 && (
            <p className={styles.empty}>{query ? `Nada encontrado para "${query}".` : props.emptyText}</p>
          )}
          {groups.map(([label, items], index) => {
            const shown = isGroupOpen(label, index)
            return (
              <section key={label || 'todos'}>
                {label && (
                  <h2>
                    <button type="button" className={styles.group} aria-expanded={shown} onClick={() => toggleGroup(label)}>
                      <Glyph name={shown ? 'abaixo' : 'direita'} size={14} />
                      {label}
                      <small>{items.length}</small>
                    </button>
                  </h2>
                )}
                {shown && (
                  <ul className={`${styles.rows} ${large ? styles.large : ''}`}>
                    {items.map(item => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={styles.row}
                          aria-current={record?.id === item.id || undefined}
                          onClick={() => setOpened({ record: item.id })}
                          onContextMenu={event => props.onContextMenu?.(event, item)}
                        >
                          <span className={styles.mark} aria-hidden="true">{props.renderMark(item, large ? 54 : 34)}</span>
                          <span className={styles.names}>
                            <strong>{getEntityName(item.name)}</strong>
                            <small>{getSummary(item)}</small>
                          </span>
                          {props.renderHint?.(item)}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>

        {isOpen && (
          <article ref={detail} className={styles.detail} aria-label={record ? getEntityName(record.name) : page?.label}>
            <header className={styles.head}>
              {record && <span className={styles.mark} aria-hidden="true">{props.renderMark(record, 60)}</span>}
              <div className={styles.title}>
                <h2>{record ? getEntityName(record.name) : page?.label}</h2>
                {record && <p>{(props.getSubtitle ?? getSummary)(record)}</p>}
              </div>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Fechar detalhes" onClick={() => setOpened({})}>
                <Glyph name="fechar" size={18} />
              </button>
            </header>
            {record && props.renderActions && <div className={styles.recordActions}>{props.renderActions(record)}</div>}
            <div key={record?.id ?? page?.id} className={styles.content}>{record ? props.renderDetail(record) : page?.content}</div>
          </article>
        )}
      </div>
    </div>
  )
}
