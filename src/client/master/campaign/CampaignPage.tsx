import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { useCampaign } from '@master/context/CampaignContext.jsx'
import { db } from '@services/database.js'
import { useLocalStorage } from '@shared/hooks/index.js'
import { Glyph } from '@shared/icons/index.jsx'
import { exportCampaignFile, restoreCampaignFile } from '../campaignFile.ts'
import Catalog from '../catalog/Catalog.tsx'
import { getTable, useRecords } from '../catalog/records.ts'
import type { CatalogRecord } from '../catalog/records.ts'
import { Lead, Section } from '../catalog/Sheet.tsx'
import sheet from '../catalog/Sheet.module.css'
import styles from './CampaignPage.module.css'

type Database = Parameters<typeof exportCampaignFile>[0]

interface SessionDraft {
  sessionNumber: number
  title: string
  date: string
  content: string
}

function getMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'erro desconhecido'
}

function formatDate(value: unknown): string {
  const [year, month, day] = String(value ?? '').split('-').map(Number)
  if (!year || !month) return String(value ?? '')
  const date = new Date(year, month - 1, day || 1)
  return date.toLocaleDateString('pt-BR', { day: day ? 'numeric' : undefined, month: 'long', year: 'numeric' })
}

function chooseFile(onChoose: (file: File) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.coalizao,.json'
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onChoose(file)
  }
  input.click()
}

function SessionForm({ initial, onSave, onCancel }: { initial: SessionDraft, onSave: (draft: SessionDraft) => void, onCancel?: () => void }) {
  const [draft, setDraft] = useState(initial)
  const change = (key: keyof SessionDraft) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = key === 'sessionNumber' ? Math.max(1, Number(event.target.value) || 1) : event.target.value
    setDraft({ ...draft, [key]: value })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    onSave({ ...draft, title: draft.title.trim() || `Sessão ${draft.sessionNumber}` })
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.fields}>
        <label><span className="input-label">Número</span><input className="input" type="number" min={1} value={draft.sessionNumber} onChange={change('sessionNumber')} /></label>
        <label><span className="input-label">Título</span><input className="input" value={draft.title} onChange={change('title')} /></label>
        <label><span className="input-label">Data</span><input className="input" value={draft.date} placeholder="2026-12-25" onChange={change('date')} /></label>
      </div>
      <label>
        <span className="input-label">O que aconteceu</span>
        <textarea className="input" rows={10} value={draft.content} onChange={change('content')} />
      </label>
      <div className={styles.buttons}>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button>}
        <button type="submit" className="btn btn-primary">Salvar sessão</button>
      </div>
    </form>
  )
}

function toDraft(record: CatalogRecord): SessionDraft {
  return {
    sessionNumber: Number(record.sessionNumber) || 1,
    title: String(record.title ?? ''),
    date: String(record.date ?? ''),
    content: String(record.content ?? record.summary ?? ''),
  }
}

export default function CampaignPage() {
  const { activeCampaign } = useCampaign() as { activeCampaign: { id: number, name?: string } | null }
  const { records, reload } = useRecords('sessionNotes')
  const [campaignName, setCampaignName] = useLocalStorage('vtt_campaign_name', activeCampaign?.name ?? 'Nova Campanha')
  const [notes, setNotes] = useLocalStorage('vtt_master_notes', '')
  const [editingId, setEditingId] = useState<string | number | null>(null)
  const [savedCount, setSavedCount] = useState(0)

  const campaignId = activeCampaign?.id ?? 'coalizao'
  const sessions = records?.filter(record => !activeCampaign || record.campaignId === campaignId)
    .map((record): CatalogRecord => ({ ...record, name: String(record.title || `Sessão ${record.sessionNumber}`) })) ?? null
  const nextNumber = Math.max(0, ...(sessions ?? []).map(session => Number(session.sessionNumber) || 0)) + 1

  async function addSession(draft: SessionDraft) {
    await getTable('sessionNotes').add({ ...draft, campaignId })
    await reload()
    setSavedCount(count => count + 1)
  }

  async function updateSession(record: CatalogRecord, draft: SessionDraft) {
    const stored: CatalogRecord = { ...record, ...draft }
    delete stored.name
    await getTable('sessionNotes').put(stored)
    await reload()
    setEditingId(null)
  }

  async function removeSession(record: CatalogRecord) {
    if (!window.confirm(`Excluir "${String(record.name)}"? Essa ação não pode ser desfeita.`)) return
    await getTable('sessionNotes').delete(record.id)
    await reload()
  }

  async function exportCampaign() {
    try {
      await exportCampaignFile(db as unknown as Database)
    } catch (error) {
      window.alert(`Não foi possível exportar: ${getMessage(error)}`)
    }
  }

  async function importCampaign(file: File) {
    try {
      await restoreCampaignFile(db as unknown as Database, file)
    } catch (error) {
      window.alert(`Não foi possível restaurar: ${getMessage(error)}`)
    }
  }

  const notesPage = (
    <div className={styles.form}>
      <label>
        <span className="input-label">Nome da campanha</span>
        <input className="input" value={campaignName} onChange={event => setCampaignName(event.target.value)} />
      </label>
      <label>
        <span className="input-label">Só você lê isto</span>
        <textarea
          className="input"
          rows={14}
          placeholder="Anotações secretas para a próxima sessão"
          value={notes}
          onChange={event => setNotes(event.target.value)}
        />
      </label>
      <p className={styles.hint}>
        A campanha fica guardada neste navegador. Exporte uma cópia depois de cada sessão, porque limpar os dados do navegador apaga tudo.
      </p>
    </div>
  )

  const newSessionPage = (
    <>
      {savedCount > 0 && <p role="status" className={styles.saved}>Sessão salva. Ela já está na lista.</p>}
      <SessionForm
        key={`${savedCount}-${nextNumber}`}
        initial={{ sessionNumber: nextNumber, title: '', date: new Date().toLocaleDateString('sv-SE'), content: '' }}
        onSave={draft => { void addSession(draft) }}
      />
    </>
  )

  return (
    <Catalog
      id="sessoes"
      noun={['sessão', 'sessões']}
      records={sessions}
      initialPage="notas"
      sidePages={[
        { id: 'notas', label: 'Notas do Mestre', icon: 'pergaminho', content: notesPage },
        { id: 'nova', label: 'Nova sessão', icon: 'mais', content: newSessionPage },
      ]}
      emptyText="Nenhuma sessão registrada. Conte como tudo começou em Nova sessão."
      compare={(a, b) => Number(b.sessionNumber) - Number(a.sessionNumber)}
      getSummary={record => formatDate(record.date)}
      getSearchText={record => [record.content]}
      renderMark={(record, size) => <span className={styles.number} style={{ width: size, height: size, fontSize: size * 0.5 }}>{String(record.sessionNumber ?? '')}</span>}
      renderActions={record => editingId !== record.id && (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setEditingId(record.id)}><Glyph name="lapis" size={16} /> Editar</button>
          <button type="button" className="btn btn-ghost" onClick={() => { void removeSession(record) }}><Glyph name="lixeira" size={16} /> Excluir</button>
        </>
      )}
      renderDetail={record => {
        if (editingId === record.id) {
          return <SessionForm initial={toDraft(record)} onSave={draft => { void updateSession(record, draft) }} onCancel={() => setEditingId(null)} />
        }
        const events = Array.isArray(record.events) ? record.events as string[] : []
        return (
          <div className={sheet.sheet}>
            <Lead text={record.content ?? record.summary} />
            {events.length > 0 && (
              <Section title="Momentos marcantes" open>
                <ul className={sheet.lines}>{events.map(event => <li key={event}>{event}</li>)}</ul>
              </Section>
            )}
          </div>
        )
      }}
      actions={(
        <>
          <button type="button" className="btn btn-ghost" onClick={() => chooseFile(file => { void importCampaign(file) })}>Importar</button>
          <button type="button" className="btn btn-primary" onClick={() => { void exportCampaign() }}><Glyph name="baixar" size={16} /> Exportar campanha</button>
        </>
      )}
    />
  )
}
