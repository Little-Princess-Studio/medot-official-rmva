import { describe, it, expect } from 'vitest';
import {
  TILE_ID_A1,
  TILE_ID_A2,
  TILE_ID_A3,
  TILE_ID_A4,
  TILE_ID_A5,
  FLOOR_AUTOTILE_TABLE,
  WALL_AUTOTILE_TABLE,
  WATERFALL_AUTOTILE_TABLE,
  isAutotile,
  autotileKind,
  autotileShape,
  resolveAutotile,
  normalTileSource,
  globalIdToRmvaTileId,
  SHEET_A1,
  SHEET_A2,
  SHEET_A3,
  SHEET_A4,
  SHEET_A5,
  SHEET_B
} from './rmvaAutotile';

describe('rmvaAutotile tables', () => {
  it('FLOOR table has 48 entries, each [TL,TR,BL,BR] quads', () => {
    expect(FLOOR_AUTOTILE_TABLE).toHaveLength(48);
    for (const entry of FLOOR_AUTOTILE_TABLE) {
      expect(entry).toHaveLength(4);
      for (const quad of entry) expect(quad).toHaveLength(2);
    }
    // Spot-check canonical values from corescript.
    expect(FLOOR_AUTOTILE_TABLE[0]).toEqual([[2, 4], [1, 4], [2, 3], [1, 3]]);
    expect(FLOOR_AUTOTILE_TABLE[47]).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]]);
  });

  it('WALL table has 16 entries', () => {
    expect(WALL_AUTOTILE_TABLE).toHaveLength(16);
    expect(WALL_AUTOTILE_TABLE[0]).toEqual([[2, 2], [1, 2], [2, 1], [1, 1]]);
    expect(WALL_AUTOTILE_TABLE[15]).toEqual([[0, 0], [3, 0], [0, 3], [3, 3]]);
  });

  it('WATERFALL table has 4 entries', () => {
    expect(WATERFALL_AUTOTILE_TABLE).toHaveLength(4);
    expect(WATERFALL_AUTOTILE_TABLE[0]).toEqual([[2, 0], [1, 0], [2, 1], [1, 1]]);
  });
});

describe('tileId classification', () => {
  it('isAutotile is true only for A1..A4 range', () => {
    expect(isAutotile(0)).toBe(false);
    expect(isAutotile(1023)).toBe(false);
    expect(isAutotile(TILE_ID_A5)).toBe(false);
    expect(isAutotile(2047)).toBe(false);
    expect(isAutotile(TILE_ID_A1)).toBe(true);
    expect(isAutotile(8191)).toBe(true);
    expect(isAutotile(8192)).toBe(false);
  });

  it('kind/shape decode matches tileId = 2048 + kind*48 + shape', () => {
    expect(autotileKind(TILE_ID_A1)).toBe(0);
    expect(autotileShape(TILE_ID_A1)).toBe(0);
    expect(autotileKind(TILE_ID_A1 + 48 + 5)).toBe(1);
    expect(autotileShape(TILE_ID_A1 + 48 + 5)).toBe(5);
    // A2 starts at kind 16.
    expect(autotileKind(TILE_ID_A2)).toBe(16);
    // A3 at kind 48, A4 at kind 80.
    expect(autotileKind(TILE_ID_A3)).toBe(48);
    expect(autotileKind(TILE_ID_A4)).toBe(80);
  });
});

describe('resolveAutotile placement', () => {
  it('A2 ground autotile -> A2 sheet, floor table', () => {
    const r = resolveAutotile(TILE_ID_A2); // kind 16, tx=0, ty=2
    expect(r.setNumber).toBe(SHEET_A2);
    expect(r.table).toBe(FLOOR_AUTOTILE_TABLE);
    expect(r.bx).toBe(0);
    expect(r.by).toBe(0); // (ty-2)*3 = 0
  });

  it('A3 wall autotile -> A3 sheet, wall table', () => {
    const r = resolveAutotile(TILE_ID_A3); // kind 48, tx=0, ty=6
    expect(r.setNumber).toBe(SHEET_A3);
    expect(r.table).toBe(WALL_AUTOTILE_TABLE);
    expect(r.by).toBe(0); // (ty-6)*2 = 0
  });

  it('A4 even row -> floor table, odd row -> wall table', () => {
    const a4Even = resolveAutotile(TILE_ID_A4); // kind 80, ty=10 (even)
    expect(a4Even.setNumber).toBe(SHEET_A4);
    expect(a4Even.table).toBe(FLOOR_AUTOTILE_TABLE);
    const a4Odd = resolveAutotile(TILE_ID_A4 + 8 * 48); // kind 88, ty=11 (odd)
    expect(a4Odd.table).toBe(WALL_AUTOTILE_TABLE);
  });

  it('A1 deep water kind 0 -> A1 sheet', () => {
    const r = resolveAutotile(TILE_ID_A1, 0);
    expect(r.setNumber).toBe(SHEET_A1);
    expect(r.bx).toBe(0);
    expect(r.by).toBe(0);
  });

  it('A1 animation frame shifts water surface', () => {
    const f0 = resolveAutotile(TILE_ID_A1, 0);
    const f1 = resolveAutotile(TILE_ID_A1, 1);
    // waterSurface = [0,1,2,1][frame]; bx = waterSurface*2.
    expect(f0.bx).toBe(0);
    expect(f1.bx).toBe(2);
  });
});

describe('normalTileSource', () => {
  it('A5 tile -> A5 sheet', () => {
    const r = normalTileSource(TILE_ID_A5);
    expect(r.setNumber).toBe(SHEET_A5);
  });

  it('B-page tile -> B sheet', () => {
    const r = normalTileSource(0);
    expect(r.setNumber).toBe(SHEET_B);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(0);
  });

  it('C/D/E pages map to successive sheets', () => {
    expect(normalTileSource(256).setNumber).toBe(SHEET_B + 1); // C
    expect(normalTileSource(512).setNumber).toBe(SHEET_B + 2); // D
    expect(normalTileSource(768).setNumber).toBe(SHEET_B + 3); // E
  });
});

describe('globalIdToRmvaTileId (inverse of import translateTileId)', () => {
  it('recovers raw RMVA tileId from Medot globalId', () => {
    // translateTileId(2048,48) = floor(2048/48)*100000 + 2048%48
    //   = 42*100000 + 32 = 4200032.
    expect(globalIdToRmvaTileId(4200032)).toBe(2048);
    // A World autotile observed in real Map001: maxId 3288.
    // translateTileId(3288,48) = floor(3288/48)*100000 + 3288%48 = 68*100000 + 24 = 6800024.
    expect(globalIdToRmvaTileId(6800024)).toBe(3288);
    expect(globalIdToRmvaTileId(0)).toBe(0);
  });

  it('round-trips with the import stride formula for a range of tileIds', () => {
    const translate = (tileId: number) => Math.floor(tileId / 48) * 100000 + (tileId % 48);
    for (const tileId of [1, 47, 1536, 2048, 2816, 4352, 5888, 8191, 3288]) {
      expect(globalIdToRmvaTileId(translate(tileId))).toBe(tileId);
    }
  });
});
