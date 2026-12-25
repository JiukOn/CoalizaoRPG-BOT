import { describe, expect, it } from 'vitest';
import { ATTRIBUTES, getBonus } from '@rules/attributes.ts';
import { getTotalPointsForLevel } from '@rules/level.ts';
import { createBlankCharacter } from '../../shared/utils/blankCharacter.js';

describe('characterUtils', () => {
  describe('ATTRIBUTES', () => {
    it('has exactly 8 attributes', () => {
      expect(ATTRIBUTES.length).toBe(8);
    });
    it('includes all required keys: vit, dex, crm, frc, int, res, pre, enr', () => {
      const keys = ATTRIBUTES.map(attr => attr.key);
      const expectedKeys = ['vit', 'dex', 'crm', 'frc', 'int', 'res', 'pre', 'enr'];
      expectedKeys.forEach(key => {
        expect(keys).toContain(key);
      });
    });
  });

  describe('getBonus', () => {
    it.each([
      [0, 0], [4, 0], [5, 1], [9, 1], [10, 2], [24, 4], [25, 5]
    ])('getBonus(%i) = %i', (input, expected) => {
      expect(getBonus(input)).toBe(expected);
    });
  });

  describe('getTotalPointsForLevel', () => {
    it('level 1 = 25', () => {
      expect(getTotalPointsForLevel(1)).toBe(25);
    });
    it('level 5 = 35', () => {
      expect(getTotalPointsForLevel(5)).toBe(35);
    });
    it('level 10 = 48', () => {
      expect(getTotalPointsForLevel(10)).toBe(48);
    });
    it('level 11 = 48 (capped at 10)', () => {
      expect(getTotalPointsForLevel(11)).toBe(48);
    });
  });

  describe('createBlankCharacter', () => {
    it('creates template with campaign ID', () => {
      const char = createBlankCharacter('camp-123');
      expect(char.campaignId).toBe('camp-123');
    });
    it('starts with nothing equipped', () => {
      expect(createBlankCharacter('camp-123').equipment).toEqual({});
    });
    it('has all 8 attributes at 0', () => {
      const char = createBlankCharacter('camp-123');
      expect(char.attributes.vit).toBe(0);
      expect(char.attributes.dex).toBe(0);
      expect(char.attributes.crm).toBe(0);
      expect(char.attributes.frc).toBe(0);
      expect(char.attributes.int).toBe(0);
      expect(char.attributes.res).toBe(0);
      expect(char.attributes.pre).toBe(0);
      expect(char.attributes.enr).toBe(0);
    });
    it('has default token color', () => {
      const char = createBlankCharacter('camp-123');
      expect(char.tokenColor).toBeDefined();
    });
  });
});
