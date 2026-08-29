import { describe, expect, it } from 'vitest';
import {
  buildExpTable,
  expForLevel,
  expForNextLevel,
  expParamsToArray,
  normalizeExpParams,
  type ExpParams
} from './expCurve';

// The VX Ace default class params [basis, extra, accA, accB].
const DEFAULT_PARAMS: ExpParams = { basis: 30, extra: 20, accelerationA: 30, accelerationB: 30 };

describe('expForLevel (verbatim RGSS3 RPG::Class#exp_for_level)', () => {
  it('returns 0 at level 1 (and below)', () => {
    expect(expForLevel(1, DEFAULT_PARAMS)).toBe(0);
    expect(expForLevel(0, DEFAULT_PARAMS)).toBe(0);
  });

  it('matches the canonical VX Ace table for default [30,20,30,30]', () => {
    // Reference values from the exact Ruby formula (RPG Maker's own EXP curve).
    expect(expForLevel(2, DEFAULT_PARAMS)).toBe(50);
    expect(expForLevel(3, DEFAULT_PARAMS)).toBe(162);
    expect(expForLevel(5, DEFAULT_PARAMS)).toBe(695);
    expect(expForLevel(10, DEFAULT_PARAMS)).toBe(5296);
    expect(expForLevel(50, DEFAULT_PARAMS)).toBe(529492);
    expect(expForLevel(99, DEFAULT_PARAMS)).toBe(2547133);
  });

  it('responds to each parameter (basis scales, extra adds, acc bends the curve)', () => {
    const higherBasis = expForLevel(50, { ...DEFAULT_PARAMS, basis: 60 });
    expect(higherBasis).toBeGreaterThan(expForLevel(50, DEFAULT_PARAMS));

    const moreExtra = expForLevel(50, { ...DEFAULT_PARAMS, extra: 100 });
    // extra adds (lv-1)*extra: +49*(100-20) = +3920 at level 50.
    expect(moreExtra - expForLevel(50, DEFAULT_PARAMS)).toBe(49 * (100 - 20));

    const steeperA = expForLevel(50, { ...DEFAULT_PARAMS, accelerationA: 50 });
    expect(steeperA).toBeGreaterThan(expForLevel(50, DEFAULT_PARAMS));
  });

  it('never divides by zero when accelerationB is 0', () => {
    expect(Number.isFinite(expForLevel(50, { ...DEFAULT_PARAMS, accelerationB: 0 }))).toBe(true);
  });
});

describe('expForNextLevel', () => {
  it('is the delta between consecutive cumulative totals (0 at level 1)', () => {
    expect(expForNextLevel(1, DEFAULT_PARAMS)).toBe(0);
    expect(expForNextLevel(3, DEFAULT_PARAMS)).toBe(
      expForLevel(3, DEFAULT_PARAMS) - expForLevel(2, DEFAULT_PARAMS)
    );
  });
});

describe('buildExpTable', () => {
  it('produces a 1..99 table with cumulative totals and per-level deltas', () => {
    const table = buildExpTable(DEFAULT_PARAMS);
    expect(table).toHaveLength(99);
    expect(table[0]).toEqual({ level: 1, totalExp: 0, toNext: 0 });
    expect(table[1]).toEqual({ level: 2, totalExp: 50, toNext: 50 });
    expect(table[98].level).toBe(99);
    expect(table[98].totalExp).toBe(2547133);
    // The cumulative total is monotonically non-decreasing.
    for (let i = 1; i < table.length; i += 1) {
      expect(table[i].totalExp).toBeGreaterThanOrEqual(table[i - 1].totalExp);
      expect(table[i].toNext).toBe(table[i].totalExp - table[i - 1].totalExp);
    }
  });

  it('honours a custom max level', () => {
    expect(buildExpTable(DEFAULT_PARAMS, 10)).toHaveLength(10);
  });
});

describe('normalizeExpParams / expParamsToArray', () => {
  it('reads a stored [basis, extra, accA, accB] array', () => {
    expect(normalizeExpParams([40, 25, 35, 28])).toEqual({
      basis: 40,
      extra: 25,
      accelerationA: 35,
      accelerationB: 28
    });
  });

  it('falls back to the engine default for missing/invalid entries', () => {
    expect(normalizeExpParams(null)).toEqual(DEFAULT_PARAMS);
    expect(normalizeExpParams([])).toEqual(DEFAULT_PARAMS);
    expect(normalizeExpParams(['x', 25])).toEqual({ ...DEFAULT_PARAMS, extra: 25 });
  });

  it('round-trips through expParamsToArray', () => {
    const arr = [40, 25, 35, 28];
    expect(expParamsToArray(normalizeExpParams(arr))).toEqual(arr);
  });
});
