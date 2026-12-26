import { useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'

interface Props {
  label: string
  doneLabel: string
  isOnline: boolean
  onReveal: () => unknown
}

export default function RevealButton({ label, doneLabel, isOnline, onReveal }: Props) {
  const [sent, setSent] = useState(false)
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={!isOnline}
      title={isOnline ? undefined : 'O servidor está desligado'}
      onClick={() => setSent(onReveal() !== false)}
    >
      <Glyph name={sent ? 'feito' : 'enviar'} size={16} /> {sent ? doneLabel : label}
    </button>
  )
}
