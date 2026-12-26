import type { CampaignBackup } from '../../../protocol/campaign.ts'
import { countBackup } from '../campaignBackup.ts'
import type { Choice } from './campaignSync.ts'
import styles from './Sync.module.css'

interface Props {
  server: CampaignBackup
  browser: CampaignBackup
  onChoose: (choice: Choice) => void
}

function Summary({ backup }: { backup: CampaignBackup }) {
  return (
    <dl className={styles.counts}>
      {countBackup(backup).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
  )
}

export default function CampaignChoice({ server, browser, onChoose }: Props) {
  const savedAt = new Date(server.exportedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  return (
    <main className={styles.choice}>
      <h1>Qual campanha você quer abrir?</h1>
      <p>A campanha deste navegador é diferente da que está no servidor. A que você não escolher fica guardada na pasta data/copias.</p>
      <div className={styles.options}>
        <section className="plate">
          <h2>No servidor</h2>
          <p>Salva em {savedAt}</p>
          <Summary backup={server} />
          <button type="button" className="btn btn-primary" onClick={() => onChoose('server')}>Abrir a do servidor</button>
        </section>
        <section className="plate">
          <h2>Neste navegador</h2>
          <p>A que estava aberta aqui</p>
          <Summary backup={browser} />
          <button type="button" className="btn btn-secondary" onClick={() => onChoose('browser')}>Abrir a deste navegador</button>
        </section>
      </div>
    </main>
  )
}
