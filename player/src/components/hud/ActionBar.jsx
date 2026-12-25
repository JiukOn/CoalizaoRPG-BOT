/* ActionBar.jsx — Floating quick-action bar for player screen */
import { useState } from 'react'
import { Zap, Heart, FlaskConical, Shield, Sparkles, Glyph } from '@shared/icons/index.jsx'
import { EntityMark } from '@shared/components/TurnStrip.jsx'
import { rollDice, classifyD20, classifyD4 } from '../../utils/diceRoller.js'
import { ATTRIBUTES, getBonus, calculateShortMovement } from '../../utils/characterUtils.js'
import { toggleStealthMode, calculateStealthScore } from '@shared/utils/stealthUtils.js'
import { getWeaponAmmo, consumeWeaponAmmo, reloadWeaponAmmo } from '@shared/utils/ammoTracker.js'
import { resolveOvercharge } from '@shared/utils/weaponOvercharge.js'
import { sfx } from '@shared/utils/sfxPlayer.js'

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
  const [rollMode, setRollMode] = useState('normal') // 'normal' | 'advantage' | 'disadvantage'
  const [isOvercharge, setIsOvercharge] = useState(false)

  if (!entity) return null

  const maxHp = entity.maxHp ?? entity.vitMax ?? (entity.attributes?.vit ? entity.attributes.vit * 2 : 20)
  const hp = entity.hp ?? maxHp
  const hpPercent = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0

  const maxEnr = entity.maxEnr ?? (entity.attributes?.enr ? entity.attributes.enr * 2 : 20)
  const enr = entity.enr ?? maxEnr
  const enrPercent = maxEnr > 0 ? Math.max(0, Math.min(100, (enr / maxEnr) * 100)) : 0

  const attrs = entity.attributes || {}

  // ── Quick Roll Attribute ───────────────────────────────────────────────────
  const rollAttribute = (attrKey, attrName) => {
    sfx.init()
    sfx.play('dice_roll')
    const rawVal = attrs[attrKey] ?? 0
    const bonus = getBonus(rawVal)

    const isSuper = rollMode === 'super_advantage'
    const isAdv = rollMode === 'advantage'
    const isDis = rollMode === 'disadvantage'
    const count = isSuper ? 3 : (isAdv || isDis ? 2 : 1)
    const results = rollDice(count, 20)
    const d20 = isSuper || isAdv ? Math.max(...results) : (isDis ? Math.min(...results) : results[0])
    const modeTag = isSuper ? ' (Super-Vantagem)' : (isAdv ? ' (Vantagem)' : (isDis ? ' (Desvantagem)' : ''))

    const classification = classifyD20(d20)
    const total = d20 + bonus

    const sign = bonus >= 0 ? `+${bonus}` : `${bonus}`
    const resultText = `Teste de **${attrName}** (${attrKey.toUpperCase()})${modeTag}: [${results.join(', ')}] → [${d20}] ${sign} = **${total}** — *${classification.label}*`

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
    setActiveSubmenu(null)
  }

  // ── Quick Short Movement (D4) ──────────────────────────────────────────────
  const rollMovement = () => {
    sfx.init()
    sfx.play('dice_roll')
    const dexBonus = getBonus(attrs.dex ?? 0)
    const [d4] = rollDice(1, 4)
    const classification = classifyD4(d4)
    const meters = calculateShortMovement(d4, dexBonus)
    const resultText = `**Movimento Curto**: [d4=${d4} *${classification.label}*] com DEX +${dexBonus} → **${meters} metros**`

    const rollData = {
      rollerName: playerName,
      avatar: entity.avatar,
      diceType: '1d4 (Movimento)',
      result: meters,
      raw: [d4],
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

  // ── Quick Melee / Ranged Attack ──────────────────────────────────────────
  const rollQuickAttack = (type = 'melee') => {
    const isMelee = type === 'melee'
    const equippedWeapon = entity.equipment?.mainHand || null
    const weaponName = equippedWeapon?.name || (isMelee ? 'Corpo a Corpo' : 'à Distância')

    // Ammo check for ranged weapons
    if (!isMelee) {
      const ammoStatus = getWeaponAmmo(equippedWeapon)
      if (ammoStatus.current <= 0) {
        sfx.init()
        sfx.play('combat_miss')
        addLog(`**Pente vazio!** ${weaponName} precisa ser recarregada.`)
        return
      }
      const ammoRes = consumeWeaponAmmo(equippedWeapon, 1)
      if (wsSend && ammoRes.updatedWeapon) {
        const updatedEquip = { ...(entity.equipment || {}), mainHand: ammoRes.updatedWeapon }
        wsSend('token_move', { data: { id: entity.tableId || entity.id, changes: { equipment: updatedEquip } } })
      }
    }

    sfx.init()
    sfx.play('dice_roll')
    const attrKey = isMelee ? 'frc' : 'pre'
    const attrName = isMelee ? 'Força' : 'Precisão'
    const attrBonus = getBonus(attrs[attrKey] ?? 0)
    const weaponBonus = equippedWeapon?.attackBonus || 0
    const totalBonus = attrBonus + weaponBonus

    const isSuper = rollMode === 'super_advantage'
    const isAdv = rollMode === 'advantage'
    const isDis = rollMode === 'disadvantage'
    const count = isSuper ? 3 : (isAdv || isDis ? 2 : 1)
    const results = rollDice(count, 20)
    const d20 = isSuper || isAdv ? Math.max(...results) : (isDis ? Math.min(...results) : results[0])
    const modeTag = isSuper ? ' [Super-Vantagem]' : (isAdv ? ' [Vantagem]' : (isDis ? ' [Desvantagem]' : ''))

    const classification = classifyD20(d20)

    // Overcharge check for ranged attacks
    let overchargeTag = ''
    if (!isMelee && isOvercharge) {
      const ocRes = resolveOvercharge(d20)
      if (ocRes.isOverheated) {
        sfx.init()
        sfx.play('combat_hit')
        addLog(ocRes.message)
        if (wsSend) {
          const curEnr = entity.enr ?? 0
          const nextEnr = Math.max(0, curEnr - 2)
          wsSend('token_move', { data: { id: entity.tableId || entity.id, changes: { enr: nextEnr } } })
          wsSend('chat_message', { text: ocRes.message, timestamp: new Date().toISOString() })
        }
        return
      }
      overchargeTag = ` [+${ocRes.extraDamage} Plasma]`
    }

    const total = d20 + totalBonus
    const sign = totalBonus >= 0 ? `+${totalBonus}` : `${totalBonus}`

    const targetDesc = targetName ? ` contra **${targetName}**` : ''
    const distDesc = targetDistance != null ? ` (${targetDistance.toFixed(1)}m)` : ''
    const resultText = `**Ataque (${weaponName})${modeTag}${overchargeTag}**${targetDesc}${distDesc}: [${results.join(', ')}] → [${d20}] ${sign} (${attrName}) = **${total}** — *${classification.label}*`

    const rollData = {
      rollerName: playerName,
      avatar: entity.avatar,
      diceType: `1d20${sign} (${weaponName})${modeTag}`,
      result: total,
      raw: results,
      modifier: totalBonus,
      classification,
      targetName,
      note: equippedWeapon?.damage ? `Arma: ${weaponName} | Dano: ${equippedWeapon.damage}` : (isMelee ? 'Rolagem de Ataque FRC vs FRC' : 'Rolagem de Ataque PRE vs DEX'),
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
  }

  // ── Tactical Reload ───────────────────────────────────────────────────────
  const handleReload = () => {
    const equippedWeapon = entity.equipment?.mainHand || null
    if (!equippedWeapon) return
    sfx.init()
    sfx.play('turn_alert')
    const res = reloadWeaponAmmo(equippedWeapon)
    if (wsSend && res.updatedWeapon) {
      const updatedEquip = { ...(entity.equipment || {}), mainHand: res.updatedWeapon }
      wsSend('token_move', { data: { id: entity.tableId || entity.id, changes: { equipment: updatedEquip } } })
    }
    addLog(res.message)
  }

  // ── Toggle Stealth Mode ───────────────────────────────────────────────────
  const handleToggleStealth = () => {
    sfx.init()
    sfx.play('turn_alert')
    const isCurrentlyStealth = !!entity.stealth?.active
    const d20 = rollDice(1, 20)[0]
    const dexBonus = getBonus(attrs.dex ?? 0)
    const score = calculateStealthScore(dexBonus, d20)
    const updated = toggleStealthMode(entity, !isCurrentlyStealth, score)
    if (wsSend) {
      wsSend('token_move', { data: { id: entity.tableId || entity.id, changes: { stealth: updated.stealth } } })
    }
    const msg = !isCurrentlyStealth
      ? `**${playerName}** entrou em **Modo Furtivo** (Teste de Furtividade: 1d20 [${d20}] ${dexBonus >= 0 ? '+' : ''}${dexBonus} = **${score}**).`
      : `**${playerName}** saiu do Modo Furtivo.`
    addLog(msg)
    if (wsSend) wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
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

const QUICK_ITEMS = [
  { key: 'potion_hp', name: 'Poção de Cura', desc: '+10 HP', icon: FlaskConical, color: '#9bbf74', type: 'hp', amount: 10 },
  { key: 'potion_enr', name: 'Elixir de Energia', desc: '+8 ENR', icon: Zap, color: '#7cc2ab', type: 'enr', amount: 8 },
  { key: 'antidote', name: 'Antídoto', desc: 'Cura Veneno / Sangria', icon: Heart, color: '#dcb765', type: 'cure' },
  { key: 'shield', name: 'Bálsamo Protetor', desc: '+Protegido', icon: Shield, color: '#b98ba6', type: 'condition', condition: 'shielded' },
]

const QUICK_SPELLS = [
  { key: 'kinetic_beam', name: 'Raio Cinético', cost: 4, attr: 'int', attrName: 'Inteligência', icon: Zap, color: '#7cc2ab', desc: 'Dano INT (12m)', isAttack: true },
  { key: 'shockwave',    name: 'Onda de Choque', cost: 6, attr: 'frc', attrName: 'Força', icon: Sparkles, color: '#dcb765', desc: 'Cone 6m AoE', isAttack: true },
  { key: 'grav_shield',  name: 'Barreira Gravitacional', cost: 5, attr: 'res', attrName: 'Resistência', icon: Shield, color: '#b98ba6', desc: '+Protegido', isCondition: 'shielded' },
  { key: 'biotic_heal',  name: 'Restauração Biótica', cost: 4, attr: 'crm', attrName: 'Carisma', icon: Heart, color: '#9bbf74', desc: 'Cura 1d4+CRM', isHeal: true },
]

  // ── Quick Item Use ─────────────────────────────────────────────────────────
  const handleUseItem = (item) => {
    sfx.init()
    sfx.play('turn_alert')
    if (item.type === 'hp') {
      const nextHp = Math.min(maxHp, hp + item.amount)
      if (wsSend) {
        wsSend('token_move', {
          data: { id: entity.tableId || entity.id, changes: { hp: nextHp } },
        })
      }
      const msg = `**${playerName}** usou **${item.name}** (+${item.amount} HP → ${nextHp}/${maxHp})`
      addLog(msg)
      if (wsSend) wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
    } else if (item.type === 'enr') {
      const nextEnr = Math.min(maxEnr, enr + item.amount)
      if (wsSend) {
        wsSend('token_move', {
          data: { id: entity.tableId || entity.id, changes: { enr: nextEnr } },
        })
      }
      const msg = `**${playerName}** usou **${item.name}** (+${item.amount} ENR → ${nextEnr}/${maxEnr})`
      addLog(msg)
      if (wsSend) wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
    } else if (item.type === 'cure') {
      const curConds = entity.conditions || []
      const nextConds = curConds.filter(c => c !== 'poisoned' && c !== 'bleeding')
      if (wsSend) {
        wsSend('token_move', {
          data: { id: entity.tableId || entity.id, changes: { conditions: nextConds } },
        })
      }
      const msg = `**${playerName}** usou **${item.name}** (Veneno e Sangria curados!)`
      addLog(msg)
      if (wsSend) wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
    } else if (item.type === 'condition') {
      const curConds = entity.conditions || []
      if (!curConds.includes(item.condition)) {
        const nextConds = [...curConds, item.condition]
        if (wsSend) {
          wsSend('token_move', {
            data: { id: entity.tableId || entity.id, changes: { conditions: nextConds } },
          })
        }
      }
      const msg = `**${playerName}** usou **${item.name}** (Condição Protegido ativada!)`
      addLog(msg)
      if (wsSend) wsSend('chat_message', { text: msg, timestamp: new Date().toISOString() })
    }
    setActiveSubmenu(null)
  }

  // ── Quick Spell / Skill Cast ───────────────────────────────────────────────
  const handleCastSpell = (spell) => {
    if (enr < spell.cost) {
      sfx.init()
      sfx.play('combat_miss')
      addLog(`Energia insuficiente para **${spell.name}** (Necessário: ${spell.cost} ENR, Atual: ${enr} ENR)`)
      return
    }

    const nextEnr = Math.max(0, enr - spell.cost)
    if (wsSend) {
      wsSend('token_move', {
        data: { id: entity.tableId || entity.id, changes: { enr: nextEnr } },
      })
    }

    sfx.init()
    sfx.play('dice_roll')

    if (spell.isHeal) {
      const crmBonus = getBonus(attrs.crm ?? 0)
      const [d4] = rollDice(1, 4)
      const healAmount = Math.max(1, d4 + crmBonus)
      const cl = classifyD4(d4)
      const resultText = `**${playerName}** conjurou **${spell.name}** [-${spell.cost} ENR]: Cura de [d4=${d4} *${cl.label}*] + CRM(${crmBonus}) = **+${healAmount} HP**`
      const rollData = {
        rollerName: playerName,
        avatar: entity.avatar,
        diceType: `1d4+${crmBonus} (${spell.name})`,
        result: healAmount,
        raw: [d4],
        modifier: crmBonus,
        classification: cl,
        targetName,
        note: `Custo: ${spell.cost} ENR | Restauração Biótica`,
      }
      addLog(resultText, null, rollData)
      if (wsSend) {
        wsSend('dice_roll', { data: { playerName, diceType: '1d4 (Cura)', result: healAmount, raw: [d4] } })
        wsSend('chat_message', { text: resultText, timestamp: new Date().toISOString() })
      }
    } else {
      const attrVal = attrs[spell.attr] ?? 0
      const bonus = getBonus(attrVal)
      const [d20] = rollDice(1, 20)
      const cl = classifyD20(d20)
      const total = d20 + bonus
      const sign = bonus >= 0 ? `+${bonus}` : `${bonus}`
      const targetDesc = targetName ? ` contra **${targetName}**` : ''
      const resultText = `**${playerName}** conjurou **${spell.name}** [-${spell.cost} ENR]${targetDesc}: [${d20}] ${sign} (${spell.attrName}) = **${total}** — *${cl.label}*`

      if (spell.isCondition) {
        const curConds = entity.conditions || []
        if (!curConds.includes(spell.isCondition)) {
          if (wsSend) {
            wsSend('token_move', {
              data: { id: entity.tableId || entity.id, changes: { conditions: [...curConds, spell.isCondition] } },
            })
          }
        }
      }

      const rollData = {
        rollerName: playerName,
        avatar: entity.avatar,
        diceType: `1d20${sign} (${spell.name})`,
        result: total,
        raw: [d20],
        modifier: bonus,
        classification: cl,
        targetName,
        note: `Custo: ${spell.cost} ENR | ${spell.desc}`,
      }
      addLog(resultText, null, rollData)
      if (wsSend) {
        wsSend('dice_roll', { data: { playerName, diceType: `1d20${sign} (${spell.name})`, result: total, raw: [d20] } })
        wsSend('chat_message', { text: resultText, timestamp: new Date().toISOString() })
        if (targetName) {
          wsSend('combat_event', { data: { summary: `${playerName} conjurou ${spell.name} em ${targetName} (${total})`, attacker: playerName, defender: targetName } })
        }
      }
    }
    setActiveSubmenu(null)
  }

  const ammo = entity.equipment?.mainHand ? getWeaponAmmo(entity.equipment.mainHand) : null
  const expanded = shown ?? canAct
  const toggleTray = (tray) => setActiveSubmenu(prev => (prev === tray ? null : tray))
  const trayTitles = { vida: 'Vida e energia', magia: 'Magias', mais: 'Mais ações' }

  const rollPlain = (sides) => {
    sfx.init()
    sfx.play('dice_roll')
    const pool = sides === 20 ? { advantage: 2, disadvantage: 2, super_advantage: 3 }[rollMode] || 1 : 1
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

            {activeSubmenu === 'magia' && (
              <>
                <div className="tray-grid">
                  {QUICK_SPELLS.map(spell => {
                    const Icon = spell.icon
                    return (
                      <button key={spell.key} className="rail-choice" disabled={enr < spell.cost} style={{ opacity: enr < spell.cost ? 0.5 : 1 }} onClick={() => handleCastSpell(spell)}>
                        <Icon size={22} color={spell.color} />
                        <span>{spell.name}<small>{spell.cost} de energia. {spell.desc}</small></span>
                      </button>
                    )
                  })}
                </div>
                {onOpenSkills && <button className="btn btn-secondary btn-sm" onClick={() => { setActiveSubmenu(null); onOpenSkills() }}>Ver todas as habilidades</button>}
              </>
            )}

            {activeSubmenu === 'mais' && (
              <>
                <div className="segmented" role="group" aria-label="Modo da rolagem">
                  {[['normal', 'Normal'], ['advantage', 'Vantagem'], ['disadvantage', 'Desvantagem'], ['super_advantage', 'Super (3d20)']].map(([id, label]) => (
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
                  <button className="rail-choice" onClick={() => rollPlain(4)}><Glyph name="d4" /> Rolar 1d4</button>
                  <button className={`rail-choice ${entity.stealth?.active ? 'is-on' : ''}`} aria-pressed={!!entity.stealth?.active} onClick={handleToggleStealth}>
                    <Glyph name="fantasma" /> {entity.stealth?.active ? `Furtivo (${entity.stealth.score})` : 'Ficar furtivo'}
                  </button>
                  <button className={`rail-choice ${isOvercharge ? 'is-on' : ''}`} aria-pressed={isOvercharge} onClick={() => setIsOvercharge(o => !o)}>
                    <Glyph name="raio" /> <span>Sobrecarga<small>Falha em 1 a 3</small></span>
                  </button>
                  {ammo && <button className="rail-choice" onClick={handleReload}><Glyph name="renovar" /> Recarregar ({ammo.current}/{ammo.capacity})</button>}
                  {onOpenCombat && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenCombat() }}><Glyph name="alvo" /> <span>Ataque completo<small>O VTT rola a defesa</small></span></button>}
                  {onOpenHotbar && <button className="rail-choice" onClick={() => { setActiveSubmenu(null); onOpenHotbar() }}><Glyph name="comando" /> Atalhos (1 a 9)</button>}
                </div>
                <h2 style={{ fontSize: '1.3rem' }}>Usar um item</h2>
                <div className="tray-grid">
                  {QUICK_ITEMS.map(item => {
                    const Icon = item.icon
                    return (
                      <button key={item.key} className="rail-choice" onClick={() => handleUseItem(item)}>
                        <Icon size={20} color={item.color} />
                        <span>{item.name}<small>{item.desc}</small></span>
                      </button>
                    )
                  })}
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
            <button className={`action ${activeSubmenu === 'magia' ? 'is-on' : ''}`} aria-expanded={activeSubmenu === 'magia'} onClick={() => toggleTray('magia')}><Glyph name="magia" size={24} /> Magia</button>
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
