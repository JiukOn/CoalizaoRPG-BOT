const TABLE_KEY = 'vtp_tableEntities'
const OLD_GENERATOR_NOTE = /^Gerado automaticamente pelo Arquétipo: |NPC gerado proceduralmente pelo motor Python/

const isGenerated = (being: unknown) => {
  const notes = (being as { notes?: unknown } | null)?.notes
  return typeof notes === 'string' && OLD_GENERATOR_NOTE.test(notes)
}

export function removeGeneratedBeings(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  try {
    const beings: unknown = JSON.parse(storage.getItem(TABLE_KEY) ?? '[]')
    if (!Array.isArray(beings)) return
    const kept = beings.filter(being => !isGenerated(being))
    if (kept.length < beings.length) storage.setItem(TABLE_KEY, JSON.stringify(kept))
  } catch (error) {
    console.error('Não consegui conferir quem está na mesa:', error)
  }
}
