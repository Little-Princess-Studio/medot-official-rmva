import { describe, it, expect } from 'vitest';
import {
  autotileKindClass,
  classTable,
  floorShapeFromConfig,
  waterfallShape,
  wallShape,
  computeAutotileShape,
  applyShape,
  type RawTileProbe
} from './autotileShape';
import {
  TILE_ID_A1,
  TILE_ID_A2,
  TILE_ID_A3,
  TILE_ID_A4,
  TILE_ID_MAX,
  FLOOR_AUTOTILE_TABLE,
  WALL_AUTOTILE_TABLE,
  WATERFALL_AUTOTILE_TABLE,
  autotileKind,
  resolveAutotile
} from './rmvaAutotile';

/** Build a probe over a small dense grid of raw tileIds; out-of-grid => null. */
function gridProbe(grid: (number | null)[][], cx: number, cy: number): RawTileProbe {
  return (dx, dy) => {
    const y = cy + dy;
    const x = cx + dx;
    if (y < 0 || y >= grid.length) return null;
    const row = grid[y];
    if (x < 0 || x >= row.length) return null;
    return row[x];
  };
}

describe('autotileKindClass — single source of truth for paint/render table choice', () => {
  it('classifies A1 water vs waterfall kinds', () => {
    expect(autotileKindClass(0)).toBe('floor'); // deep sea surface
    expect(autotileKindClass(1)).toBe('floor');
    expect(autotileKindClass(5)).toBe('waterfall');
    expect(autotileKindClass(7)).toBe('waterfall');
    expect(autotileKindClass(4)).toBe('floor'); // even -> not waterfall
    expect(autotileKindClass(6)).toBe('floor');
  });

  it('classifies A2 ground as floor', () => {
    expect(autotileKindClass(16)).toBe('floor');
    expect(autotileKindClass(47)).toBe('floor');
  });

  it('classifies A3 walls as wall', () => {
    expect(autotileKindClass(48)).toBe('wall');
    expect(autotileKindClass(79)).toBe('wall');
  });

  it('classifies A4 alternating rows (even=floor tops, odd=wall sides)', () => {
    // kind 80 -> ty=10 (even) -> floor (wall tops)
    expect(autotileKindClass(80)).toBe('floor');
    // kind 88 -> ty=11 (odd) -> wall (wall sides)
    expect(autotileKindClass(88)).toBe('wall');
  });

  // The critical anti-divergence guarantee: paint class MUST select the same
  // render table that resolveAutotile uses, for EVERY autotile kind.
  it('matches resolveAutotile table choice for every autotile kind', () => {
    for (let raw = TILE_ID_A1; raw < TILE_ID_MAX; raw += 48) {
      const kind = autotileKind(raw);
      const paintTable = classTable(autotileKindClass(kind));
      const renderTable = resolveAutotile(raw, 0).table;
      expect(renderTable, `kind ${kind} table mismatch`).toBe(paintTable);
    }
  });
});

describe('floorShapeFromConfig — Cyclone getShapeForConfiguration port', () => {
  it('fully surrounded => shape 0', () => {
    expect(floorShapeFromConfig([true, true, true, true, true, true, true, true])).toBe(0);
  });

  it('fully isolated => shape 46', () => {
    expect(floorShapeFromConfig([false, false, false, false, false, false, false, false])).toBe(46);
  });

  it('emits only indices valid for the FLOOR render table (0..46)', () => {
    // Exhaustively across all 256 cardinal/diagonal combinations, the shape must
    // index into FLOOR_AUTOTILE_TABLE (48 entries) — never out of range.
    for (let mask = 0; mask < 256; mask++) {
      const config = Array.from({ length: 8 }, (_v, i) => (mask & (1 << i)) !== 0);
      const shape = floorShapeFromConfig(config);
      expect(shape).toBeGreaterThanOrEqual(0);
      expect(shape).toBeLessThan(FLOOR_AUTOTILE_TABLE.length);
    }
  });

  it('top edge only (T false, sides+bottom true) selects a top-border shape', () => {
    // [TL,T,TR,L,R,BL,B,BR] — no top neighbor; matches row 20 ([_,x,_,o,o,o,o,o]).
    expect(floorShapeFromConfig([true, false, true, true, true, true, true, true])).toBe(20);
  });
});

describe('waterfallShape — Cyclone getWaterfallShapeForPosition port', () => {
  it('both sides => 0, left => 1, right => 2, none => 3', () => {
    expect(waterfallShape(true, true)).toBe(0);
    expect(waterfallShape(true, false)).toBe(1);
    expect(waterfallShape(false, true)).toBe(2);
    expect(waterfallShape(false, false)).toBe(3);
  });

  it('all shapes index into WATERFALL_AUTOTILE_TABLE', () => {
    for (const [l, r] of [[true, true], [true, false], [false, true], [false, false]] as const) {
      expect(waterfallShape(l, r)).toBeLessThan(WATERFALL_AUTOTILE_TABLE.length);
    }
  });
});

describe('wallShape — Cyclone getWallShapeForPosition port', () => {
  it('vertical-run base shapes', () => {
    expect(wallShape(true, true, 1)).toBe(0);
    expect(wallShape(true, false, 1)).toBe(8);
    expect(wallShape(false, true, 1)).toBe(2);
    expect(wallShape(false, false, 1)).toBe(10);
  });

  it('column-type offsets (0:+1, 2:+4, 3:+5, 1:+0)', () => {
    expect(wallShape(false, false, 0)).toBe(11);
    expect(wallShape(false, false, 2)).toBe(14);
    expect(wallShape(false, false, 3)).toBe(15);
    expect(wallShape(false, false, 1)).toBe(10);
  });

  it('all 16 (above,below,columnType) combinations index into WALL_AUTOTILE_TABLE', () => {
    for (const above of [true, false]) {
      for (const below of [true, false]) {
        for (const ct of [0, 1, 2, 3] as const) {
          const s = wallShape(above, below, ct);
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThan(WALL_AUTOTILE_TABLE.length);
        }
      }
    }
  });
});

describe('computeAutotileShape — integrated neighbor probing', () => {
  it('A2 ground surrounded by same kind => interior shape 0', () => {
    const g = TILE_ID_A2; // kind 16, floor
    const grid = [
      [g, g, g],
      [g, g, g],
      [g, g, g]
    ];
    const shape = computeAutotileShape(g, gridProbe(grid, 1, 1));
    expect(shape).toBe(0);
  });

  it('A2 ground alone among empty => isolated shape 46', () => {
    const g = TILE_ID_A2;
    const grid = [
      [0, 0, 0],
      [0, g, 0],
      [0, 0, 0]
    ];
    expect(computeAutotileShape(g, gridProbe(grid, 1, 1))).toBe(46);
  });

  it('floor treats map border (null) as same-kind => corner cell still interior', () => {
    const g = TILE_ID_A2;
    // Paint at top-left corner of a 2x2 all-same block; OOB above/left => match.
    const grid = [
      [g, g],
      [g, g]
    ];
    expect(computeAutotileShape(g, gridProbe(grid, 0, 0))).toBe(0);
  });

  it('A3 wall: isolated single cell (no vertical neighbors, no columns) => 15', () => {
    const w = TILE_ID_A3; // kind 48, wall
    const grid = [
      [0, 0, 0],
      [0, w, 0],
      [0, 0, 0]
    ];
    // above=false, below=false => base 10; columnType: single same-kind row with
    // no left/right neighbors => neither column => 3 => +5 => 15.
    expect(computeAutotileShape(w, gridProbe(grid, 1, 1))).toBe(15);
  });

  it('waterfall: kind 5, water to both sides => shape 0', () => {
    const wf = TILE_ID_A1 + 5 * 48; // kind 5, waterfall
    const grid = [[wf, wf, wf]];
    expect(computeAutotileShape(wf, gridProbe(grid, 1, 0))).toBe(0);
  });

  it('waterfall: kind 5, isolated => shape 3', () => {
    const wf = TILE_ID_A1 + 5 * 48;
    const grid = [[0, wf, 0]];
    expect(computeAutotileShape(wf, gridProbe(grid, 1, 0))).toBe(3);
  });

  it('different autotile kinds do not connect (A2 kind16 vs kind17)', () => {
    const a = TILE_ID_A2; // kind 16
    const b = TILE_ID_A2 + 48; // kind 17
    const grid = [
      [b, b, b],
      [b, a, b],
      [b, b, b]
    ];
    // a is surrounded by a DIFFERENT kind => fully isolated => 46.
    expect(computeAutotileShape(a, gridProbe(grid, 1, 1))).toBe(46);
  });
});

describe('applyShape — kind-preserving shape replacement', () => {
  it('keeps kind, swaps shape', () => {
    const raw = TILE_ID_A2 + 17; // kind 16, shape 17
    const next = applyShape(raw, 0);
    expect(autotileKind(next)).toBe(16);
    expect(next).toBe(TILE_ID_A2); // kind 16 shape 0
  });

  it('round-trips an arbitrary kind/shape', () => {
    const raw = TILE_ID_A4 + 3 * 48 + 9; // some A4 kind, shape 9
    const kind = autotileKind(raw);
    const next = applyShape(raw, 5);
    expect(autotileKind(next)).toBe(kind);
    expect((next - TILE_ID_A1) % 48).toBe(5);
  });
});
