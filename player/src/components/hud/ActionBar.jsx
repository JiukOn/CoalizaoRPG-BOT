/* ActionBar.jsx — Floating quick-action bar for player screen */
import { getNearDeath } from '@rules/nearDeath.ts'
import { getFinalAttributes } from '@rules/attributes.ts'
import { useState } from 'react'
import { Zap, Heart, FlaskConical, Shield, Sparkles, Glyph } from '@shared/icons/index.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { rollDice, classifyD20, classifyD4 } from '@rules/dice.ts'
import { ATTRIBUTES, getBonus } from '@rules/attributes.ts'
import { longMovement, shortMovement } from '@rules/movement.ts'
import { canAct as canEntityAct, canMove, getBlock, rollMovementDie, rollTest } from '@rules/effects.ts'
import { STEALTH_MODES, VISIBLE, rollStealth } from '@rules/stealth.ts'
import { wearAttackerWeapon } from '@rules/durability.ts'
import { findLauncher, getLoaded, listProjectiles, spendProjectile } from '@rules/projectiles.ts'
import { investigate } from '@rules/investigation.ts'
import { getTendencyName, toTendencyList } from '@shared/utils/tendencies.js'
import InvestigationTray from '@client/player/InvestigationTray.tsx'
import { consumeItem, findCatalogItem, getConsumables } from '@shared/utils/consumables.js'
import { getModificationBonuses } from '@rules/weaponModifications.ts'
import { getWeaponModifications } from '@rules/combat.ts'
import { BASE_ITEMS } from '@data/items/index.js'
import { findEquippedWeapon } from '@rules/equipment.ts'
import { sfx } from '@shared/utils/sfxPlayer.js'

const ITEMS_BY_ID = new Map(BASE_ITEMS.map(item => [item.id, item]))

export default function ActionBar({
  entity,
  playerName,
  wsSend,
  addLog,
  hasTarget = false,
  targetName = null,
  targetDistance = null,
  targetCover = null,
  canAct = true,
  onOpenSkills,
  onOpenCombat,
  onOpenHotbar,
}) {
  const [shown, setShown] = useState(null)
  const [activeSubmenu, setActiveSubmenu] = useState(null) // 'attributes' | 'spells' | 'hp' | null
  const [tendency, setTendency] = useState(null)
  const [rollMode, setRollMode] = useState('normal') // 'normal' | 'advantage' | 'disadvantage'

  if (!entity) return null

  const nearDeath = getNearDeath(entity)
  if (nearDeath) {
    return (
      <div className="actions" role="status">
        <div className="plate near-death">
          <Glyph name="caveira" size={34} />
          <span>
            <strong>Quase Morte, turno {nearDeath.turns} de {nearDeath.limit}</strong>
            Você está inconsciente e não pode agir.
          </span>
        </div>
      </div>
    )
  }

  const turnBlock = getBlock(entity)
  if (!canEntityAct(entity)) {
    return (
      <div className="actions" role="status">
        <div className="plate near-death">
          <Glyph name="caveira" size={34} />
          <span>
            <strong>{turnBlock.reason}</strong>
            Você não pode agir agora.
          </span>
        </div>
      </div>
    )
  }

  const { hp, maxHp, enr, maxEnr } = entity
  const hpPercent = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0

  const enrPercent = maxEnr > 0 ? Math.max(0, Math.min(100, (enr / maxEnr) * 100)) : 0

  const attrs = getFinalAttributes(entity)
  const equipped = findEquippedWeapon(entity.equipment, ITEMS_BY_ID)
  const launcher = findLauncher(entity, ITEMS_BY_ID)
  const projectiles = listProjectiles(entity, ITEMS_BY_ID)
  const loaded = getLoaded(entity) ?? (launcher ? projectiles[0] ?? null : null)
  const shooter = { ...entity, projectile: loaded }
  const tendencies = toTendencyList(entity.tendencies)

  const updateMe = (changes) => wsSend?.('token_move', { data: { id: entity.tableId || entity.id, changes } })

  const tellTable = (text) => {
    addLog(text)
    wsSend?.('chat_message', { text, timestamp: new Date().toISOString() })
  }

  const applyTestEffects = ({ notes, selfDamage }) => {
    notes.forEach(note => tellTable(`**${playerName}**: ${note}.`))
    if (selfDamage > 0) updateMe({ hp: Math.max(0, hp - selfDamage) })
  }

  const takeMode = () => {
    setTendency(null)
    return { advantage: rollMode === 'advantage' || tendency !== null, disadvantage: rollMode === 'disadvantage' }
  }

  const rollWithMode = (attribute, action) => rollTest(entity, { attribute, action, ...takeMode() })

  const tendencyTag = tendency ? `, tendência ${getTendencyName(tendency)}` : ''

  const testInvestigation = (id, attribute) => {
    sfx.init()
    sfx.play('dice_roll')
    const result = investigate(entity, id, attribute, takeMode())
    tellTable(`**${playerName}**${tendencyTag}. ${result.message}`)
    applyTestEffects(result)
  }

  const MODE_TAGS = { advantage: ' (Vantagem)', disadvantage: ' (Desvantagem)', normal: '' }

  // ── Quick Roll Attribute ───────────────────────────────────────────────────
  const rollAttribute = (attrKey, attrName) => {
    sfx.init()
    sfx.play('dice_roll')
    const rawVal = attrs[attrKey] ?? 0
    const test = rollWithMode(attrKey, 'test')
    const { results, roll: d20 } = test
    const bonus = getBonus(rawVal) + test.modifier
    const modeTag = MODE_TAGS[test.mode]

    const classification = classifyD20(d20)
    const total = d20 + bonus

    const sign = bonus >= 0 ? `+${bonus}` : `${bonus}`
    const resultText = `Teste de **${attrName}** (${attrKey.toUpperCase()})${modeTag}${tendencyTag}: [${results.join(', ')}] → [${d20}] ${sign} = **${total}** — *${classification.label}*`

    const rollData = {
      rollerName: playerName,
      avatar: entity.avatar,
      diceType: `1d20${sign} (${attrName})${modeTag}`,
      result: total,
      raw: results,
      modifier: bonus,
      classification,
    }
    addLog(resultText, null, rollData)
    if (wsSend) {
      wsSend('dice_roll', {
        data: {
          playerName,
          diceType: `1d20${sign} (${attrName})`,
          result: total,
          raw: [d20],
        },
      })
      wsSend('chat_message', {
        text: resultText,
        timestamp: new Date().toISOString(),
      })
    }
    applyTestEffects(test)
    setActiveSubmenu(null)
  }

  // ── Quick Short Movement (D4) ──────────────────────────────────────────────
  const rollMovement = () => {
    if (!canMove(entity)) {
      addLog(`**${turnBlock.reason}**: você não consegue se mover neste turno.`)
      return
    }
    sfx.init()
    sfx.play('dice_roll')
    const dexBonus = getBonus(attrs.dex ?? 0)
    const { roll: d4, results: movementDice, notes } = rollMovementDie(entity)
    notes.forEach(note => tellTable(`**${playerName}**: ${note}.`))
    const classification = classifyD4(d4)
    const meters = shortMovement(d4, dexBonus)
    const resultText = `**Movimento Curto**: [d4=${d4} *${classification.label}*] com DEX +${dexBonus} → **${meters} metros**`

    const rollData = {
      rollerName: playerName,
      avatar: entity.avatar,
      diceType: '1d4 (Movimento)',
      result: meters,
      raw: movementDice,
      modifier: dexBonus,
      classification,
      note: `1d4 (${d4}) + DEX (${dexBonus}) = ${meters} metros`,
    }
    addLog(resultText, null, rollData)
    if (wsSend) {
      wsSend('dice_roll', {
        data: {
          playerName,
          diceType: '1d4 (Movimento)',
          result: meters,
          raw: [d4],
        },
      })
      wsSend('chat_message', {
        text: resultText,
        timestamp: new Date().toISOString(),
      })
    }
  }

  const rollTravel = () => {
    sfx.init()
    sfx.play('dice_roll')
    const { roll, notes } = rollMovementDie(entity)
    const kilometers = longMovement(roll, getBonus(attrs.dex ?? 0))
    tellTable(`**${playerName}**, viagem do dia: 1d4 = ${roll}, até **${kilometers} km**.${notes.map(note => ` ${note}.`).join('')}`)
    setActiveSubmenu(null)
  }

  // ── Quick Melee / Ranged Attack ──────────────────────────────────────────
  const rollQuickAttack = (type = 'melee') => {
    const isMelee = type === 'melee'
    const equippedWeapon = !isMelee && loaded ? { ...loaded, name: launcher ? `${launcher.item.name}, ${loaded.name}` : loaded.name } : equipped?.weapon || null
    const weaponName = equippedWeapon?.name || (isMelee ? 'Corpo a Corpo' : 'à Distância')

    if (!isMelee && launcher && !shooter.projectile) {
      addLog(`**${launcher.item.name}** precisa de um projétil, e a mochila não tem nenhum.`)
      return
    }
    if (!isMelee && launcher?.range && targetDistance > launcher.range) {
      addLog(`**${launcher.item.name}** alcança ${launcher.range} m, e o alvo está mais longe.`)
      return
    }

    sfx.init()
    sfx.play('dice_roll')
    const attrKey = isMelee ? 'frc' : 'pre'
    const attrName = isMelee ? 'Força' : 'Precisão'
    const attrBonus = getBonus(attrs[attrKey] ?? 0)
    const weaponBonus = getModificationBonuses(getWeaponModifications(entity), attrKey).attack
    const test = rollWithMode(attrKey, 'attack')
    const { results, roll: d20 } = test
    const totalBonus = attrBonus + weaponBonus + test.modifier
    const modeTag = MODE_TAGS[test.mode]

    const classification = classifyD20(d20)

    const total = d20 + totalBonus
    const sign = totalBonus >= 0 ? `+${totalBonus}` : `${totalBonus}`

    const targetDesc = targetName ? ` contra **${targetName}**` : ''
    const distDesc = targetDistance != null ? ` (${targetDistance.toFixed(1)}m)` : ''
    const resultText = `**Ataque (${weaponName})${modeTag}**${targetDesc}${distDesc}: [${results.join(', ')}] → [${d20}] ${sign} (${attrName}) = **${total}** — *${classification.label}*`

    const rollData = {
      rollerName: playerName,
      avatar: entity.avatar,
      diceType: `1d20${sign} (${weaponName})${modeTag}`,
      result: total,
      raw: results,
      modifier: totalBonus,
      classification,
      targetName,
      note: equippedWeapon?.damage ? `Arma: ${weaponName} | Dano: ${equippedWeapon.damage}` : `Ataque de ${isMelee ? 'FRC' : 'PRE'} contra a Defesa do alvo`,
    }
    addLog(resultText, null, rollData)
    if (wsSend) {
      wsSend('dice_roll', {
        data: {
          playerName,
          diceType: `1d20${sign} (${isMelee ? 'Ataque CaC' : 'Ataque Dist'})${modeTag}`,
          result: total,
          raw: results,
        },
      })
      wsSend('chat_message', {
        text: resultText,
        timestamp: new Date().toISOString(),
      })
      if (targetName) {
        wsSend('combat_event', {
          data: {
            summary: `${playerName} atacou ${targetName} (${total})`,
            attacker: playerName,
            defender: targetName,
          },
        })
      }
    }
    applyTestEffects(test)
    const shot = isMelee ? null : spendProjectile(shooter)
    if (shot) {
      updateMe({ ...shot.changes, projectile: loaded })
      tellTable(`**${playerName}** ${shot.message}`)
    }
    const worn = wearAttackerWeapon(isMelee ? entity : shooter, { attackType: type, attackRoll: d20, hit: false }, ITEMS_BY_ID)
    if (worn) {
      updateMe(worn.changes)
      tellTable(`**${playerName}**: ${worn.message}`)
    }
  }

  const { stealth } = entity
  const stealthLabel = stealth?.level === 'partial' ? 'Parcialmente oculto' : 'Oculto'
  const stealthTitle = stealth?.active
    ? `${stealthLabel} (${stealth.score})${stealth.needsRetest ? ', role de novo' : ''}`
    : 'Furtividade'

  const testStealth = (modeId) => {
    sfx.init()
    sfx.play('dice_roll')
    const result = rollStealth(entity, modeId, takeMode())
    updateMe({ stealth: result.stealth })
    tellTable(`**${playerName}**. ${result.message}`)
    applyTestEffects(result)
  }

  const leaveStealth = () => {
    updateMe({ stealth: VISIBLE })
    tellTable(`**${playerName}** saiu da furtividade.`)
  }

  // ── Quick HP Adjust ────────────────────────────────────────────────────────
  const adjustHp = (delta) => {
    const nextHp = Math.max(0, Math.min(maxHp, hp + delta))
    if (nextHp === hp) return
    const isHeal = delta > 0
    sfx.init()
    if (isHeal) sfx.play('turn_alert')
    else sfx.play('combat_hit')

    if (wsSend) {
      wsSend('token_move', {
        data: {
          id: entity.tableId || entity.id,
          changes: { hp: nextHp },
        },
      })
      const logText = isHeal
        ? `${playerName} recuperou +${delta} HP (${nextHp}/${maxHp})`
        : `${playerName} sofreu ${delta} HP (${nextHp}/${maxHp})`
      addLog(logText)
      wsSend('chat_message', { text: logText, timestamp: new Date().toISOString() })
    }
  }

  // ── Quick ENR Adjust ───────────────────────────────────────────────────────
  const adjustEnr = (delta) => {
    const nextEnr = Math.max(0, Math.min(maxEnr, enr + delta))
    if (nextEnr === enr) return
    if (wsSend) {
      wsSend('token_move', {
        data: {
          id: entity.tableId || entity.id,
          changes: { enr: nextEnr },
        },
      })
      const logText = `${playerName} ajustou Energia: ${nextEnr}/${maxEnr}`
      addLog(logText)
    }
  }

  // ── Quick Item Use ─────────────────────────────────────────────────────────
  const consumables = getConsumables(entity.inventory)

  const handleUseItem = (item) => {
    const result = consumeItem(entity, item.id, BASE_ITEMS)
    if (!result) return
    sfx.init()
    sfx.play('dice_roll')
    const msg = `**${playerName}** ${result.message}`
    addLog(msg)
    if (wsSend) {
      wsSend('token_move', { data: { id: entity.tableId || entity.id, changes: result.changes } })
      wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
    }
    setActiveSubmenu(null)
  }

  const expanded = shown ?? canAct
  const toggleTray = (tray) => setActiveSubmenu(prev => (prev === tray ? null : tray))
  const trayTitles = { vida: 'Vida e energia', mais: 'Mais ações' }

  const rollPlain = (sides) => {
    sfx.init()
    sfx.play('dice_roll')
    const pool = sides === 20 ? { advantage: 2, disadvantage: 2 }[rollMode] || 1 : 1
    const results = rollDice(pool, sides)
    const used = rollMode === 'disadvantage' && sides === 20 ? Math.min(...results) : Math.max(...results)
    const classification = sides === 20 ? classifyD20(used) : classifyD4(used)
    addLog(`${playerName} rolou 1d${sides}: ${used} (${classification.label})`)
    wsSend('dice_roll', { data: { playerName, diceType: `1d${sides}`, result: used, advantage: pool > 1 && rollMode !== 'disadvantage', raw: results } })
  }

  return (
    <>
      <button className="plate vitals" onClick={() => toggleTray('vida')} aria-expanded={activeSubmenu === 'vida'} aria-label="Vida e energia">
        <EntityMark entity={{ ...entity, entityType: 'hero' }} size={46} />
        <span>
          <strong>{entity.name}</strong>
          <span className="vital-row">
            <span className="vital-track"><i style={{ width: `${hpPercent}%`, background: 'var(--enemy)' }} /></span>
            {hp}/{maxHp} vida
          </span>
          <span className="vital-row">
            <span className="vital-track"><i style={{ width: `${enrPercent}%`, background: 'var(--hero)' }} /></span>
            {enr}/{maxEnr} energia
          </span>
        </span>
      </button>

      <div className="actions">
        {activeSubmenu && (
          <div className="plate action-tray">
            <div className="tray-head">
              <h2>{trayTitles[activeSubmenu]}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setActiveSubmenu(null)} aria-label="Fechar">
                <Glyph name="fechar" size={16} />
              </button>
            </div>

            {activeSubmenu === 'vida' && [
              { label: 'Vida', value: hp, max: maxHp, change: adjustHp },
              { label: 'Energia', value: enr, max: maxEnr, change: adjustEnr },
            ].map(row => (
              <div key={row.label} className="rail-row">
                <span>{row.label}: <strong style={{ color: 'var(--text-primary)' }}>{row.value} de {row.max}</strong></span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-secondary btn-icon" onClick={() => row.change(-1)} aria-label={`Tirar 1 de ${row.label}`}><Glyph name="min" size={16} /></button>
                  <button className="btn btn-secondary btn-icon" onClick={() => row.change(1)} aria-label={`Somar 1 em ${row.label}`}><Glyph name="mais" size={16} /></button>
                </span>
              </div>
            ))}

            {activeSubmenu === 'mais' && (
              <>
                <div className="segmented" role="group" aria-label="Modo da rolagem">
                  {[['normal', 'Normal'], ['advantage', 'Vantagem'], ['disadvantage', 'Desvantagem']].map(([id, label]) => (
                    <button key={id} className={rollMode === id ? 'is-on' : ''} aria-pressed={rollMode === id} onClick={() => setRollMode(id)}>{label}</button>
                  ))}
                </div>
                <div className="segmented" role="group" aria-label="Testes de atributo">
                  {ATTRIBUTES.map(attr => {
                    const bonus = getBonus(attrs[attr.key] ?? 0)
                    return (
                      <button key={attr.key} onClick={() => rollAttribute(attr.key, attr.name)} title={`Testar ${attr.name}`}>
                        {attr.abbr} {bonus >= 0 ? `+${bonus}` : bonus}
                      </button>
                    )
                  })}
                </div>
                <div className="tray-grid">
                  <button className="rail-choice" onClick={rollMovement}><Glyph name="passos" /> Mover (1d4)</button>
                  <button className="rail-choice" onClick={rollTravel}><Glyph name="mapa" /> <span>Viajar (1d4)<small>Quilômetros no dia</small></span></button>
                  <button className="rail-choice" onClick={() => rollPlain(4)}><Glyph name="d4" /> Rolar 1d4</button>
                  {onOpenCombat && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenCombat() }}><Glyph name="alvo" /> <span>Ataque completo<small>O VTT rola a defesa</small></span></button>}
                  {onOpenHotbar && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenHotbar() }}><Glyph name="comando" /> Atalhos (1 a 9)</button>}
                </div>
                {tendencies.length > 0 && (
                  <>
                    <h2 style={{ fontSize: '1.3rem' }}>Tendências</h2>
                    <p>Se o teste combina com uma delas, marque antes de rolar para ter Vantagem.</p>
                    <div className="segmented" role="group" aria-label="Tendência do próximo teste">
                      {tendencies.map(id => (
                        <button key={id} className={tendency === id ? 'is-on' : ''} aria-pressed={tendency === id} onClick={() => setTendency(tendency === id ? null : id)}>{getTendencyName(id)}</button>
                      ))}
                    </div>
                  </>
                )}
                <h2 style={{ fontSize: '1.3rem' }}>Investigar</h2>
                <InvestigationTray onInvestigate={testInvestigation} />
                {projectiles.length > 0 && (
                  <>
                    <h2 style={{ fontSize: '1.3rem' }}>Projétil</h2>
                    <div className="tray-grid">
                      {projectiles.map(option => (
                        <button key={option.id} className={`rail-choice ${loaded?.id === option.id ? 'is-on' : ''}`} aria-pressed={loaded?.id === option.id} onClick={() => updateMe({ projectile: entity.projectile?.id === option.id ? null : option })}>
                          <Glyph name="distancia" /> <span>{option.name}<small>{option.damage}, {option.quantity} na mochila</small></span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <h2 style={{ fontSize: '1.3rem' }}>{stealthTitle}</h2>
                <div className="tray-grid">
                  {STEALTH_MODES.map(mode => (
                    <button key={mode.id} className={`rail-choice ${stealth?.active && stealth.mode === mode.id ? 'is-on' : ''}`} onClick={() => testStealth(mode.id)} title={mode.hint}>
                      <Glyph name="fantasma" /> <span>{mode.label}<small>1d20 + {mode.attribute.toUpperCase()}</small></span>
                    </button>
                  ))}
                  {stealth?.active && <button className="rail-choice" onClick={leaveStealth}><Glyph name="fechar" /> Sair da furtividade</button>}
                </div>
                <h2 style={{ fontSize: '1.3rem' }}>Usar um item</h2>
                <div className="tray-grid">
                  {consumables.length === 0 && <p>Você não tem consumíveis na mochila.</p>}
                  {consumables.map(item => (
                    <button key={item.id} className="rail-choice" onClick={() => handleUseItem(item)} title={findCatalogItem(item, BASE_ITEMS)?.description['pt-br'] || ''}>
                      <FlaskConical size={20} />
                      <span>{item.name}<small>{item.quantity ?? 1} na mochila</small></span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {expanded && hasTarget && (
          <div className="plate target-plate">
            <Glyph name="alvo" size={16} color="var(--enemy)" />
            <strong>{targetName}</strong>
            {targetDistance != null && <span>{targetDistance.toFixed(1).replace('.', ',')} m</span>}
            {targetCover && targetCover.coverType !== 'none' && <span>{targetCover.label}</span>}
          </div>
        )}

        {expanded ? (
          <div className="actions-main">
            <button className="action" onClick={() => rollQuickAttack('melee')}><Glyph name="corpo" size={24} /> Corpo a corpo</button>
            <button className="action" onClick={() => rollQuickAttack('ranged')}><Glyph name="distancia" size={24} /> À distância</button>
            <button className="die-button" onClick={() => rollPlain(20)} aria-label="Rolar 1d20"><Glyph name="d20" size={34} />Rolar</button>
            <button className="action" onClick={() => { setActiveSubmenu(null); onOpenSkills() }}><Glyph name="magia" size={24} /> Habilidades</button>
            <button className={`action ${activeSubmenu === 'mais' ? 'is-on' : ''}`} aria-expanded={activeSubmenu === 'mais'} onClick={() => toggleTray('mais')}><Glyph name="mais" size={24} /> Mais</button>
          </div>
        ) : null}
        <button
          className="plate actions-toggle"
          aria-expanded={expanded}
          onClick={() => { setShown(!expanded); setActiveSubmenu(null) }}
        >
          <Glyph name={expanded ? 'abaixo' : 'acima'} size={14} /> {expanded ? 'Esconder ações' : 'Minhas ações'}
        </button>
      </div>
    </>
  )
}
