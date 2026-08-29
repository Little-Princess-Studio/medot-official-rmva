import { describe, expect, it } from 'vitest';
import {
  applyGeneratedCurve,
  buildStatRows,
  generateCurve,
  readStatTable,
  setStatValue,
  statValue,
  STAT_PARAM_COUNT,
  STAT_TABLE_LEVELS,
  type StatTable
} from './statCurve';

// A small real-shape table: 8 params x 100 levels. Level 0 = zeros, level 1 has
// distinct values per param so indexing is verifiable. data[param + 8*level].
const makeTable = (): StatTable => {
  const data = new Array<number>(STAT_PARAM_COUNT * STAT_TABLE_LEVELS).fill(0);
  // level 1 = [562,41,20,16,10,10,20,15] (the real default-class level-1 row).
  const level1 = [562, 41, 20, 16, 10, 10, 20, 15];
  level1.forEach((v, p) => { data[p + 8 * 1] = v; });
  // level 99 MaxHP = 7319 (param 0).
  data[0 + 8 * 99] = 7319;
  return { xsize: 8, ysize: 100, zsize: 1, data };
};

describe('readStatTable', () => {
  it('keeps a well-formed 8x100 table with its data length', () => {
    const t = readStatTable(makeTable());
    expect(t.xsize).toBe(8);
    expect(t.ysize).toBe(100);
    expect(t.zsize).toBe(1);
    expect(t.data).toHaveLength(800);
  });

  it('falls back to a zero-filled 8x100 table for malformed input', () => {
    const t = readStatTable(null);
    expect(t.xsize).toBe(8);
    expect(t.ysize).toBe(100);
    expect(t.data).toHaveLength(800);
    expect(t.data.every((v) => v === 0)).toBe(true);
  });

  it('pads a short data array to xsize*ysize', () => {
    const t = readStatTable({ xsize: 8, ysize: 100, zsize: 1, data: [1, 2, 3] });
    expect(t.data).toHaveLength(800);
    expect(t.data[0]).toBe(1);
    expect(t.data[799]).toBe(0);
  });
});

describe('statValue (data[param + xsize*level])', () => {
  it('reads each parameter at level 1', () => {
    const t = makeTable();
    expect(statValue(t, 0, 1)).toBe(562); // MaxHP
    expect(statValue(t, 1, 1)).toBe(41);  // MaxMP
    expect(statValue(t, 2, 1)).toBe(20);  // ATK
    expect(statValue(t, 7, 1)).toBe(15);  // LUK
  });

  it('reads MaxHP at level 99', () => {
    expect(statValue(makeTable(), 0, 99)).toBe(7319);
  });

  it('returns 0 for out-of-range param or level', () => {
    const t = makeTable();
    expect(statValue(t, 8, 1)).toBe(0);
    expect(statValue(t, 0, 100)).toBe(0);
    expect(statValue(t, -1, 1)).toBe(0);
  });
});

describe('setStatValue (immutable)', () => {
  it('sets one cell and leaves the source untouched', () => {
    const t = makeTable();
    const next = setStatValue(t, 0, 1, 999);
    expect(statValue(next, 0, 1)).toBe(999);
    // Original unchanged.
    expect(statValue(t, 0, 1)).toBe(562);
    expect(next).not.toBe(t);
    expect(next.data).not.toBe(t.data);
  });

  it('preserves dimensions, the level-0 row, and all other params/levels', () => {
    const t = makeTable();
    const next = setStatValue(t, 2, 1, 77); // change ATK at level 1
    expect(next.xsize).toBe(8);
    expect(next.ysize).toBe(100);
    expect(next.data).toHaveLength(800);
    // level 0 stays zero.
    for (let p = 0; p < 8; p += 1) expect(statValue(next, p, 0)).toBe(0);
    // other params at level 1 unchanged.
    expect(statValue(next, 0, 1)).toBe(562);
    expect(statValue(next, 1, 1)).toBe(41);
    // MaxHP at level 99 unchanged.
    expect(statValue(next, 0, 99)).toBe(7319);
  });

  it('rounds non-integers and ignores out-of-range targets', () => {
    const t = makeTable();
    expect(statValue(setStatValue(t, 0, 1, 12.7), 0, 1)).toBe(13);
    expect(setStatValue(t, 99, 1, 5)).toEqual(readStatTable(t)); // param out of range -> unchanged
  });
});

describe('buildStatRows', () => {
  it('builds a 1..99 row list for one parameter', () => {
    const rows = buildStatRows(makeTable(), 0);
    expect(rows).toHaveLength(99);
    expect(rows[0]).toEqual({ level: 1, value: 562 });
    expect(rows[98]).toEqual({ level: 99, value: 7319 });
  });
});

describe('generateCurve (RM power interpolation)', () => {
  it('inflation 0 is a straight line from base to max', () => {
    const curve = generateCurve(562, 7319, 0);
    expect(curve).toHaveLength(99);
    expect(curve[0]).toBe(562);   // level 1 = base
    expect(curve[98]).toBe(7319); // level 99 = max
    // midpoint is ~linear: 562 + (7319-562)*49/98 = 3940 (real data shows 3941).
    expect(curve[49]).toBeGreaterThanOrEqual(3939);
    expect(curve[49]).toBeLessThanOrEqual(3942);
  });

  it('positive inflation bends slow-early/steep-late (midpoint below linear)', () => {
    const linear = generateCurve(0, 1000, 0)[49];
    const inflated = generateCurve(0, 1000, 50)[49];
    expect(inflated).toBeLessThan(linear);
    // endpoints still anchored.
    expect(generateCurve(0, 1000, 50)[0]).toBe(0);
    expect(generateCurve(0, 1000, 50)[98]).toBe(1000);
  });

  it('negative inflation bends steep-early/flat-late (midpoint above linear)', () => {
    const linear = generateCurve(0, 1000, 0)[49];
    const deflated = generateCurve(0, 1000, -50)[49];
    expect(deflated).toBeGreaterThan(linear);
  });
});

describe('applyGeneratedCurve (immutable)', () => {
  it('writes levels 1..99 of one param, preserving level 0 + other params + dims', () => {
    const t = makeTable();
    const curve = generateCurve(100, 200, 0);
    const next = applyGeneratedCurve(t, 1, curve); // overwrite MaxMP curve
    expect(statValue(next, 1, 1)).toBe(100);
    expect(statValue(next, 1, 99)).toBe(200);
    // level 0 stays zero, dims preserved.
    expect(statValue(next, 1, 0)).toBe(0);
    expect(next.data).toHaveLength(800);
    // MaxHP (param 0) untouched.
    expect(statValue(next, 0, 1)).toBe(562);
    expect(statValue(next, 0, 99)).toBe(7319);
    // immutable.
    expect(next).not.toBe(t);
    expect(statValue(t, 1, 99)).toBe(0);
  });
});
