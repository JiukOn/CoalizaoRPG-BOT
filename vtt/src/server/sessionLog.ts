import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS combat_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_code TEXT, round_number INTEGER, attacker TEXT, target TEXT,
    action_type TEXT, dice_result INTEGER, damage_dealt INTEGER DEFAULT 0, is_crit INTEGER DEFAULT 0, details TEXT, timestamp TEXT
  );
  CREATE TABLE IF NOT EXISTS dice_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_code TEXT, author TEXT, dice_type TEXT, result INTEGER,
    bonus INTEGER DEFAULT 0, total INTEGER, classification TEXT, timestamp TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_combat_session ON combat_logs(session_code);
  CREATE INDEX IF NOT EXISTS idx_dice_session ON dice_history(session_code);
`

const text = z.string().max(500)

export const CombatEntrySchema = z.object({
  session_code: text,
  round_number: z.number().int().default(1),
  attacker: text,
  target: text.nullish(),
  action_type: text.default('attack'),
  dice_result: z.number().int().nullish(),
  damage_dealt: z.number().int().default(0),
  is_crit: z.boolean().default(false),
  details: text.nullish(),
})

export const DiceEntrySchema = z.object({
  session_code: text,
  author: text,
  dice_type: text.default('d20'),
  result: z.number().int(),
  bonus: z.number().int().default(0),
  total: z.number().int(),
  classification: text.nullish(),
})

export function openSessionLog(file: string, legacyFile?: string) {
  mkdirSync(dirname(file), { recursive: true })
  if (legacyFile && !existsSync(file) && existsSync(legacyFile)) {
    const legacy = new DatabaseSync(legacyFile)
    legacy.prepare('VACUUM INTO ?').run(file)
    legacy.close()
  }
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: false })
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(SCHEMA)

  const insertCombat = db.prepare(`INSERT INTO combat_logs
    (session_code, round_number, attacker, target, action_type, dice_result, damage_dealt, is_crit, details, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insertDice = db.prepare(`INSERT INTO dice_history
    (session_code, author, dice_type, result, bonus, total, classification, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  const combatTotals = db.prepare(`SELECT COUNT(*) AS actions, COALESCE(SUM(damage_dealt), 0) AS damage, COALESCE(SUM(is_crit), 0) AS crits
    FROM combat_logs WHERE session_code = ?`)
  const topDamage = db.prepare(`SELECT attacker AS name FROM combat_logs WHERE session_code = ?
    GROUP BY attacker HAVING SUM(damage_dealt) > 0 ORDER BY SUM(damage_dealt) DESC LIMIT 1`)
  const d20Totals = db.prepare(`SELECT COUNT(*) AS rolls, AVG(result) AS average
    FROM dice_history WHERE session_code = ? AND LOWER(dice_type) = 'd20'`)
  const topRoller = db.prepare(`SELECT author AS name FROM dice_history WHERE session_code = ?
    GROUP BY author ORDER BY COUNT(*) DESC LIMIT 1`)
  const recentCombat = db.prepare(`SELECT round_number, attacker, target, damage_dealt, action_type, timestamp
    FROM combat_logs WHERE session_code = ? ORDER BY id DESC LIMIT 20`)

  return {
    logCombat(entry: z.infer<typeof CombatEntrySchema>) {
      insertCombat.run(entry.session_code, entry.round_number, entry.attacker, entry.target ?? null, entry.action_type,
        entry.dice_result ?? null, entry.damage_dealt, Number(entry.is_crit), entry.details ?? null, new Date().toISOString())
    },

    logDice(entry: z.infer<typeof DiceEntrySchema>) {
      insertDice.run(entry.session_code, entry.author, entry.dice_type, entry.result, entry.bonus, entry.total,
        entry.classification ?? null, new Date().toISOString())
    },

    stats(sessionCode: string) {
      const combat = combatTotals.get(sessionCode)!
      const d20 = d20Totals.get(sessionCode)!
      return {
        session_code: sessionCode,
        total_combat_actions: Number(combat.actions),
        total_damage_dealt: Number(combat.damage),
        total_crits: Number(combat.crits),
        total_dice_rolls: Number(d20.rolls),
        avg_d20: Math.round(Number(d20.average ?? 0) * 100) / 100,
        top_damage_dealer: String(topDamage.get(sessionCode)?.name ?? 'Nenhum'),
        top_roller: String(topRoller.get(sessionCode)?.name ?? 'Nenhum'),
        history_logs: recentCombat.all(sessionCode),
      }
    },

    close: () => db.close(),
  }
}
