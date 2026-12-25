import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as diceRoller from '../../shared/utils/diceRoller.js';
import { rollInitiative, resolveAttack, resolveDodge, getDefense, parseDamageFormula } from '../../shared/utils/combatUtils.js';

describe('combatUtils', () => {
  let rollDiceSpy;
  
  beforeEach(() => {
    rollDiceSpy = vi.spyOn(diceRoller, 'rollDice');
  });
  
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('rollInitiative', () => {
    it('sorts entities by total descending', () => {
      rollDiceSpy.mockReturnValueOnce([10]).mockReturnValueOnce([15]);
      const entities = [
        { id: '1', dex: 10 }, // bonus 2 -> total 12
        { id: '2', dex: 5 }   // bonus 1 -> total 16
      ];
      const result = rollInitiative(entities);
      expect(result[0].id).toBe('2');
      expect(result[1].id).toBe('1');
    });
    it('adds DEX bonus to roll', () => {
      rollDiceSpy.mockReturnValue([10]);
      const entities = [{ id: '1', dex: 15 }];
      const result = rollInitiative(entities);
      expect(result[0].initiativeTotal).toBe(13); // 10 + 3
    });
    it('includes classification for each roll', () => {
      rollDiceSpy.mockReturnValue([20]);
      const entities = [{ id: '1', dex: 10 }];
      const result = rollInitiative(entities);
      expect(result[0].classification).toBeDefined();
    });
  });

  describe('getDefense', () => {
    it('is the FRC bonus plus any other bonus', () => {
      const defender = { attributes: { frc: 10, res: 20 }, defenseBonus: 1 };
      expect(getDefense(defender, 'melee')).toBe(3);
      expect(getDefense(defender, 'ranged', 2)).toBe(5);
    });
    it('uses RES against energy attacks', () => {
      expect(getDefense({ attributes: { frc: 10, res: 20 } }, 'magic')).toBe(4);
    });
  });

  describe('resolveAttack', () => {
    const rolls = (...values) => values.forEach(v => rollDiceSpy.mockReturnValueOnce([v]));
    const attacker = { attributes: { frc: 10, pre: 10, enr: 10 }, multipliers: { frc: 1.5 } };

    it('uses the final attribute with the class multiplier', () => {
      rolls(10, 4);
      const result = resolveAttack({ attacker, defender: { frc: 5 }, attackType: 'melee' });
      expect(result.attackTotal).toBe(13);
      expect(result.defense).toBe(1);
      expect(result.hit).toBe(true);
    });
    it('hits when the total equals the defense', () => {
      rolls(2, 1);
      expect(resolveAttack({ attacker, defender: { frc: 20 }, attackType: 'ranged' }).hit).toBe(true);
    });
    it('misses below the defense and on a natural 1', () => {
      rolls(2);
      expect(resolveAttack({ attacker, defender: { frc: 25 }, attackType: 'ranged' }).hit).toBe(false);
      rolls(1);
      expect(resolveAttack({ attacker, defender: { frc: 0 }, attackType: 'ranged' }).hit).toBe(false);
    });
    it('halves the FRC bonus on unarmed damage and subtracts the defense', () => {
      rolls(10, 4);
      const result = resolveAttack({ attacker, defender: { frc: 10 }, attackType: 'melee' });
      expect(result.damageBonus).toBe(1);
      expect(result.damage).toBe(3);
    });
    it('uses the weapon dice with the full bonus', () => {
      rolls(10, 3);
      const armed = { ...attacker, weaponDamage: '1d4 + 2' };
      const result = resolveAttack({ attacker: armed, defender: { frc: 5 }, attackType: 'melee' });
      expect(result.damage).toBe(7);
    });
    it('never deals negative damage', () => {
      rolls(20, 1);
      expect(resolveAttack({ attacker, defender: { frc: 40 }, attackType: 'melee' }).damage).toBe(0);
    });
  });

  describe('parseDamageFormula', () => {
    it('accepts only d4 and d20', () => {
      expect(parseDamageFormula('2d4 - 1')).toEqual({ count: 2, faces: 4, modifier: -1 });
      expect(parseDamageFormula('1d8')).toBeNull();
      expect(parseDamageFormula('')).toBeNull();
    });
  });

  describe('resolveDodge', () => {
    it('dodged when dodgeTotal > attackerRollTotal', () => {
      rollDiceSpy.mockReturnValueOnce([15]);
      const result = resolveDodge(10, 16); // defenderDEX
      expect(result.dodged).toBe(true);
    });
    it('not dodged when dodgeTotal <= attackerRollTotal', () => {
      rollDiceSpy.mockReturnValueOnce([10]);
      const result = resolveDodge(10, 15);
      expect(result.dodged).toBe(false);
    });
  });
});
