/**
 * Pure (no-Vue, no-DOM) RPG Maker VX Ace stat-growth-curve maths.
 *
 * A class's `params` is an RGSS3 `Table(xsize=8, ysize=100, zsize=1)` flattened
 * to `{ xsize, ysize, zsize, data: number[800] }`. It holds the base value of
 * each of the 8 parameters (MaxHP, MaxMP, ATK, DEF, MAT, MDF, AGI, LUK) for
 * every level 0..99. RGSS Table indexing is `data[x + xsize*(y + ysize*z)]`, so
 * for parameter `p` (the x axis) and `level` (the y axis, z = 0):
 *
 *   value = data[p + xsize * level]
 *
 * (verified against runtime `Game_Actor#param_base` = `class.params[param_id,
 * @level]` and real imported Classes data). Level 0 is unused (zeros); the
 * gameplay curve is levels 1..99.
 *
 * Every mutation here is immutable and preserves the Table's dimensions, the
 * level-0 row, and every parameter the caller did not touch, so the data stays
 * byte-identical on round-trip except for the explicit edits.
 */

export const STAT_PARAM_COUNT = 8;
export const STAT_TABLE_LEVELS = 100; // rows 0..99
export const STAT_MAX_LEVEL = 99;

export interface StatTable {
  xsize: number;
  ysize: number;
  zsize: number;
  data: number[];
}

export interface StatLevelRow {
  /** 1-based level. */
  level: number;
  /** The parameter's base value at this level. */
  value: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberAt(data: number[], index: number): number {
  const raw = data[index];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
}

/**
 * Coerce an unknown stored value into a clean StatTable. Tolerates a missing or
 * malformed Table by returning a zero-filled 8x100 one, and pads/truncates the
 * data array to exactly xsize*ysize so indexing is always safe.
 */
export function readStatTable(value: unknown): StatTable {
  const record = isRecord(value) ? value : {};
  const xsize = typeof record.xsize === 'number' && record.xsize > 0 ? record.xsize : STAT_PARAM_COUNT;
  const ysize = typeof record.ysize === 'number' && record.ysize > 0 ? record.ysize : STAT_TABLE_LEVELS;
  const zsize = typeof record.zsize === 'number' && record.zsize > 0 ? record.zsize : 1;
  const sourceData = Array.isArray(record.data) ? record.data : [];
  const length = xsize * ysize * zsize;
  const data = new Array<number>(length);
  for (let index = 0; index < length; index += 1) {
    data[index] = numberAt(sourceData as number[], index);
  }
  return { xsize, ysize, zsize, data };
}

/** Base value of parameter `paramId` at `level` (0 if out of range). */
export function statValue(table: StatTable, paramId: number, level: number): number {
  if (paramId < 0 || paramId >= table.xsize) return 0;
  if (level < 0 || level >= table.ysize) return 0;
  return numberAt(table.data, paramId + table.xsize * level);
}

/** Immutably set one (paramId, level) cell, returning a fresh Table. */
export function setStatValue(table: StatTable, paramId: number, level: number, value: number): StatTable {
  const next = readStatTable(table);
  if (paramId < 0 || paramId >= next.xsize) return next;
  if (level < 0 || level >= next.ysize) return next;
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  next.data[paramId + next.xsize * level] = safe;
  return next;
}

/** Rows for one parameter's curve over levels 1..maxLevel (default 99). */
export function buildStatRows(table: StatTable, paramId: number, maxLevel: number = STAT_MAX_LEVEL): StatLevelRow[] {
  const rows: StatLevelRow[] = [];
  const top = Math.min(maxLevel, table.ysize - 1);
  for (let level = 1; level <= top; level += 1) {
    rows.push({ level, value: statValue(table, paramId, level) });
  }
  return rows;
}

/**
 * Generate one parameter's curve from a base (level-1) value, a max (level-99)
 * value, and an `inflation` shaping the bend, mirroring RPG Maker VX Ace's
 * "Generate Curve" dialog.
 *
 * The per-level value is a power interpolation between base and max:
 *
 *   t = (level - 1) / (maxLevel - 1)            // 0 at lvl 1, 1 at maxLevel
 *   value = round(base + (max - base) * t^exp)
 *
 * `inflation` is RM's -100..+100 "rate of change" knob mapped to the exponent:
 *   inflation  0  -> exp 1.0  (straight line; RM's default class curve)
 *   inflation +N  -> exp > 1  (slow early, steep late)
 *   inflation -N  -> exp < 1  (steep early, flat late)
 * Mapping: exp = inflation >= 0 ? 1 + inflation/50 : 1 / (1 - inflation/50)
 * (so +50 -> 2x, -50 -> 0.5x), clamped to a sane range.
 */
export function generateCurve(base: number, max: number, inflation: number, maxLevel: number = STAT_MAX_LEVEL): number[] {
  const clampedInflation = Math.max(-100, Math.min(100, inflation));
  const exp = clampedInflation >= 0 ? 1 + clampedInflation / 50 : 1 / (1 - clampedInflation / 50);
  const span = max - base;
  const denom = Math.max(1, maxLevel - 1);
  const result: number[] = [];
  for (let level = 1; level <= maxLevel; level += 1) {
    const t = (level - 1) / denom;
    result.push(Math.round(base + span * Math.pow(t, exp)));
  }
  return result;
}

/**
 * Immutably write a generated curve (values for levels 1..generated.length) into
 * one parameter of the Table, preserving level 0, the Table dimensions, and all
 * other parameters.
 */
export function applyGeneratedCurve(table: StatTable, paramId: number, generated: readonly number[]): StatTable {
  const next = readStatTable(table);
  if (paramId < 0 || paramId >= next.xsize) return next;
  for (let i = 0; i < generated.length; i += 1) {
    const level = i + 1;
    if (level >= next.ysize) break;
    const value = generated[i];
    next.data[paramId + next.xsize * level] = Number.isFinite(value) ? Math.round(value) : 0;
  }
  return next;
}
