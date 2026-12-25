import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  rollDie, rollDice, classifyD20, classifyD4
} from '@rules/dice.ts';

describe('diceRoller', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('rollDie', () => {
    it('returns 1-20 for D20', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      expect(rollDie(20)).toBe(20);
      vi.spyOn(Math, 'random').mockReturnValue(0);
      expect(rollDie(20)).toBe(1);
    });
    it('returns 1-4 for D4', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      expect(rollDie(4)).toBe(4);
      vi.spyOn(Math, 'random').mockReturnValue(0);
      expect(rollDie(4)).toBe(1);
    });
    it('throws for invalid die (D6, D8, D12)', () => {
      expect(() => rollDie(6)).toThrow();
      expect(() => rollDie(8)).toThrow();
      expect(() => rollDie(12)).toThrow();
    });
    it('uses Math.random internally', () => {
      const spy = vi.spyOn(Math, 'random');
      rollDie(20);
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('rollDice', () => {
    it('rolls multiple dice and returns array of results', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const results = rollDice(3, 20);
      expect(results).toHaveLength(3);
      expect(results).toEqual([11, 11, 11]);
    });
  });

  describe('classifyD20', () => {
    it('20 → critical', () => expect(classifyD20(20).type).toBe('critical'));
    it('13-19 → good (test 13 and 19)', () => {
      expect(classifyD20(13).type).toBe('good');
      expect(classifyD20(19).type).toBe('good');
    });
    it('10-12 → neutral (test 10 and 12)', () => {
      expect(classifyD20(10).type).toBe('neutral');
      expect(classifyD20(12).type).toBe('neutral');
    });
    it('2-9 → bad (test 2 and 9)', () => {
      expect(classifyD20(2).type).toBe('bad');
      expect(classifyD20(9).type).toBe('bad');
    });
    it('1 → disaster', () => expect(classifyD20(1).type).toBe('disaster'));
  });

  describe('classifyD4', () => {
    it('4 → critical', () => expect(classifyD4(4).type).toBe('critical'));
    it('3 → good', () => expect(classifyD4(3).type).toBe('good'));
    it('2 → bad', () => expect(classifyD4(2).type).toBe('bad'));
    it('1 → disaster', () => expect(classifyD4(1).type).toBe('disaster'));
  });
});
