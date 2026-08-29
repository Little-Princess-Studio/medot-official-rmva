import { describe, expect, it } from 'vitest';
import type { RmvaResolver } from './rmvaResolver';
import {
  formatDamage,
  formatDropItem,
  formatEffect,
  formatEnemyAction,
  formatFeature,
  formatLearning,
  formatParams
} from './rmvaFormatters';

/** Deterministic fake resolver so formatter tests are pure (no store). */
const fakeResolver: RmvaResolver = {
  name: (tableId, id) => {
    const numeric = typeof id === 'number' ? id : Number(id);
    if (numeric === 0 || numeric === -1) return 'None';
    const table: Record<string, Record<number, string>> = {
      skills: { 1: 'Attack', 3: 'Heal', 8: 'Fireball' },
      items: { 5: 'Potion' },
      weapons: { 2: 'Sword' },
      armors: { 4: 'Shield' },
      states: { 2: 'Poison' },
      common_events: { 1: 'Intro' }
    };
    return table[tableId]?.[numeric] ?? `${tableId} #${id}`;
  },
  systemName: (arrayField, index) => {
    const table: Record<string, Record<number, string>> = {
      elements: { 1: 'Physical', 2: 'Fire', 3: 'Ice' },
      skillTypes: { 1: 'Magic', 2: 'Special' }
    };
    return table[arrayField]?.[index] ?? `${arrayField} #${index}`;
  }
};

describe('formatFeature', () => {
  it('formats an element rate as "Element Rate: Fire ×150%"', () => {
    const line = formatFeature({ code: 11, dataId: 2, value: 1.5 }, fakeResolver);
    expect(line).toBe('Element Rate: Fire ×150%');
  });

  it('formats a parameter feature with the param name', () => {
    const line = formatFeature({ code: 21, dataId: 2, value: 1.2 }, fakeResolver);
    expect(line).toBe('Parameter: Attack ×120%');
  });

  it('formats an add-skill feature resolving the skill name', () => {
    const line = formatFeature({ code: 43, dataId: 3, value: 0 }, fakeResolver);
    expect(line).toBe('Add Skill: Heal');
  });

  it('formats an attack-state feature with percentage value', () => {
    const line = formatFeature({ code: 32, dataId: 2, value: 0.5 }, fakeResolver);
    expect(line).toBe('Attack State: Poison (50%)');
  });

  it('degrades gracefully for an unknown feature code', () => {
    const line = formatFeature({ code: 999, dataId: 1, value: 2 }, fakeResolver);
    expect(line).toContain('#999');
  });
});

describe('formatEffect', () => {
  it('formats recover HP with flat + percent', () => {
    expect(formatEffect({ code: 11, dataId: 0, value1: 0.25, value2: 100 }, fakeResolver)).toBe(
      'Recover HP: 25% + 100'
    );
  });

  it('formats add-state with the state name and chance', () => {
    expect(formatEffect({ code: 21, dataId: 2, value1: 0.8, value2: 0 }, fakeResolver)).toBe(
      'Add State: Poison (80%)'
    );
  });

  it('formats learn-skill resolving the skill name', () => {
    expect(formatEffect({ code: 43, dataId: 8, value1: 0, value2: 0 }, fakeResolver)).toBe(
      'Learn Skill: Fireball'
    );
  });

  it('formats common-event resolving the event name', () => {
    expect(formatEffect({ code: 44, dataId: 1, value1: 0, value2: 0 }, fakeResolver)).toBe(
      'Common Event: Intro'
    );
  });
});

describe('formatDamage', () => {
  it('formats an HP-damage struct into a readable line', () => {
    const line = formatDamage({ type: 1, elementId: 2, formula: 'a.atk * 4 - b.def * 2', variance: 20, critical: true }, fakeResolver);
    expect(line).toContain('HP Damage');
    expect(line).toContain('Fire');
    expect(line).toContain('a.atk * 4 - b.def * 2');
  });

  it('returns a "None" line for damage type 0', () => {
    const line = formatDamage({ type: 0, elementId: 0, formula: '', variance: 20, critical: false }, fakeResolver);
    expect(line).toContain('None');
  });
});

describe('formatLearning', () => {
  it('formats a learning as "Lv5 → Heal"', () => {
    expect(formatLearning({ level: 5, skillId: 3 }, fakeResolver)).toBe('Lv5 → Heal');
  });
});

describe('formatDropItem', () => {
  it('formats an item drop as "Potion (1/10)"', () => {
    expect(formatDropItem({ kind: 1, dataId: 5, denominator: 10 }, fakeResolver)).toBe('Potion (1/10)');
  });

  it('formats a weapon drop resolving the weapon name', () => {
    expect(formatDropItem({ kind: 2, dataId: 2, denominator: 5 }, fakeResolver)).toBe('Sword (1/5)');
  });

  it('formats a kind-0 drop as "None"', () => {
    expect(formatDropItem({ kind: 0, dataId: 0, denominator: 1 }, fakeResolver)).toBe('None');
  });
});

describe('formatEnemyAction', () => {
  it('formats an always-condition action as "Attack (rating 5)"', () => {
    expect(formatEnemyAction({ skillId: 1, conditionType: 0, conditionParam1: 0, conditionParam2: 0, rating: 5 }, fakeResolver)).toBe(
      'Attack (rating 5)'
    );
  });

  it('includes a turn condition when present', () => {
    const line = formatEnemyAction({ skillId: 8, conditionType: 1, conditionParam1: 2, conditionParam2: 0, rating: 6 }, fakeResolver);
    expect(line).toContain('Fireball');
    expect(line).toContain('Turn');
  });
});

describe('formatParams', () => {
  it('labels an 8-param array with names', () => {
    const lines = formatParams([100, 50, 20, 15, 18, 12, 22, 10]);
    expect(lines[0]).toBe('Max HP: 100');
    expect(lines[2]).toBe('Attack: 20');
    expect(lines[7]).toBe('Luck: 10');
  });
});
