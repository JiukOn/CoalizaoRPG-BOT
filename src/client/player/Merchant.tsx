import { useState } from 'react'
import { BASE_ITEMS } from '@data/items/index.js'
import Modal from '@shared/components/Modal.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getMoney } from '@shared/utils/money.js'
import { buildMerchantCatalogs, getSellValue } from '@shared/utils/merchantShop.js'
import type { PlayerActionInput } from '../../protocol/playerActions.ts'
import { playSound } from '../sound.ts'
import type { BagEntry, TableEntity } from './session.ts'
import styles from './Windows.module.css'

interface Props {
  entity: TableEntity
  onAction: (action: PlayerActionInput) => void
  onClose: () => void
}

interface Ware {
  id: string
  name: string
  type: string
  weight: number
  cost: number
  damage?: string
  defense?: string
}

interface Shop {
  id: string
  name: string
  desc: string
  items: Ware[]
}

const SHOPS = Object.values(buildMerchantCatalogs(BASE_ITEMS)) as Shop[]
const GLYPHS: Record<string, string> = { weapon: 'corpo', shield: 'ficha' }

const describe = ({ damage, defense, weight }: Ware) => [damage && `Dano ${damage}`, defense && `Defesa ${defense}`, `${weight} kg`].filter(Boolean).join(', ')

export default function Merchant({ entity, onAction, onClose }: Props) {
  const [shopId, setShopId] = useState(SHOPS[0]?.id)
  const [isSelling, setIsSelling] = useState(false)
  const shop = SHOPS.find(({ id }) => id === shopId)
  const money = getMoney(entity)
  const bag = entity.inventory ?? []

  const trade = (action: PlayerActionInput) => {
    playSound('turn_alert')
    onAction(action)
  }

  return (
    <Modal isOpen onClose={onClose} title="Mercador">
      <div className={styles.window}>
        <div className={styles.row}>
          <strong>Você tem {money} ₾</strong>
          <div className="segmented">
            <button type="button" className={isSelling ? '' : 'is-on'} aria-pressed={!isSelling} onClick={() => setIsSelling(false)}>Comprar</button>
            <button type="button" className={isSelling ? 'is-on' : ''} aria-pressed={isSelling} onClick={() => setIsSelling(true)}>Vender ({bag.length})</button>
          </div>
        </div>
        {!isSelling && (
          <>
            <div className="segmented" role="group" aria-label="Lojas">
              {SHOPS.map(({ id, name }) => <button key={id} type="button" className={id === shopId ? 'is-on' : ''} aria-pressed={id === shopId} onClick={() => setShopId(id)}>{name}</button>)}
            </div>
            <p className="text-muted">{shop?.desc}</p>
            <ul className={styles.list}>
              {shop?.items.map(ware => (
                <li key={ware.id}>
                  <Glyph name={GLYPHS[ware.type] ?? 'mochila'} size={22} />
                  <span><strong>{ware.name}</strong><small>{describe(ware)}</small></span>
                  <button type="button" className="btn btn-primary btn-sm" disabled={money < ware.cost} onClick={() => trade({ kind: 'buy', itemId: ware.id })} aria-label={`Comprar ${ware.name} por ${ware.cost} ₾`}>{ware.cost} ₾</button>
                </li>
              ))}
            </ul>
          </>
        )}
        {isSelling && bag.length === 0 && <p>Sua mochila está vazia. Não há o que vender.</p>}
        {isSelling && bag.length > 0 && (
          <ul className={styles.list}>
            {bag.map((item: BagEntry, index) => (
              <li key={`${index}-${item.id}`}>
                <Glyph name={GLYPHS[item.type ?? ''] ?? 'mochila'} size={22} />
                <span><strong>{item.name}</strong><small>{(item.quantity ?? 1) > 1 ? `${item.quantity} na mochila, vende um por vez` : 'Metade do preço'}</small></span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => trade({ kind: 'sell', index, itemId: item.id })} aria-label={`Vender ${item.name} por ${getSellValue(item)} ₾`}>+{getSellValue(item)} ₾</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
