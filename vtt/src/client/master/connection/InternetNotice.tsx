import { useState } from 'react'
import { CopyButton } from './Invitation.tsx'
import { getPublicInvite } from './publicInvite.ts'
import { useServer } from './useServer.ts'

export default function InternetNotice() {
  const { internet: { state, address, message, isReplaced }, sessionCode } = useServer()
  const [seen, setSeen] = useState('')

  if (state === 'opening' && message) return <div className="plate connection-notice" role="alert"><p>{message}</p></div>
  if (state !== 'open' || !isReplaced || !address || seen === address) return null
  return (
    <div className="plate connection-notice" role="alert">
      <p>O link da internet mudou. Mande o novo para quem está longe.</p>
      <CopyButton text={getPublicInvite(address, sessionCode)} label="Copiar link" />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSeen(address)}>Fechar</button>
    </div>
  )
}
