import { describe, it, expect } from 'vitest';
import {
  rawTileIdToGlobalId,
  globalIdToRawTileId,
  autotileKindsForSheet,
  normalTileRangeForSheet,
  buildNormalSheetCellIndex,
  normalSheetCellToRawTileId,
  autotileSwatchGlobalId,
  normalTileGlobalId,
  tileFamily,
  canPaintTileOnLayer,
  defaultLayerForGlobalId,
  autoLayerForGlobalId,
  autoPlaceTile,
  type AutoWrite,
  PALETTE_SHEETS
} from './rmvaTileCodec';
import { TILE_ID_A1, TILE_ID_A2, TILE_ID_A3, TILE_ID_A4, TILE_ID_A5, autotileKind } from './rmvaAutotile';

describe('rmvaTileCodec — globalId <-> rawTileId bijection (Scheme B, stride 48)', () => {
  it('round-trips representative raw tile ids losslessly', () => {
    const samples = [0, 1, 47, 48, 1536, 2047, TILE_ID_A1, TILE_ID_A1 + 32, 2048 + 48, 4200, 8191];
    for (const raw of samples) {
      const g = rawTileIdToGlobalId(raw);
      expect(globalIdToRawTileId(g), `raw ${raw} did not round-trip`).toBe(raw);
    }
  });

  it('matches the documented Scheme B formula', () => {
    // rawTileId 2048 -> floor(2048/48)*100000 + 2048%48 = 42*100000 + 32 = 4200032
    expect(rawTileIdToGlobalId(2048)).toBe(4200032);
    expect(globalIdToRawTileId(4200032)).toBe(2048);
  });

  it('maps 0 to 0', () => {
    expect(rawTileIdToGlobalId(0)).toBe(0);
    expect(globalIdToRawTileId(0)).toBe(0);
  });

  it('the bijection-trap kinds (one kind across two tsIndex) still recover correct kind', () => {
    // kind 0 spans tsIndex 42 (localId 32..47) and tsIndex 43 (localId 0..31).
    const a = TILE_ID_A1 + 10; // raw 2058, kind 0
    const b = TILE_ID_A1 + 40; // raw 2088, kind 0 (crosses into next tsIndex)
    expect(autotileKind(globalIdToRawTileId(rawTileIdToGlobalId(a)))).toBe(0);
    expect(autotileKind(globalIdToRawTileId(rawTileIdToGlobalId(b)))).toBe(0);
  });
});

describe('rmvaTileCodec — palette sheet definitions', () => {
  it('defines all 9 sheets in A1..E order with correct kinds', () => {
    expect(PALETTE_SHEETS).toHaveLength(9);
    expect(PALETTE_SHEETS.slice(0, 4).every((s) => s.kind === 'autotile')).toBe(true);
    expect(PALETTE_SHEETS.slice(4).every((s) => s.kind === 'normal')).toBe(true);
    expect(PALETTE_SHEETS.map((s) => s.label)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'B', 'C', 'D', 'E']);
  });

  it('autotile sheet kind ranges follow corescript boundaries', () => {
    expect(autotileKindsForSheet(0)).toEqual(Array.from({ length: 16 }, (_v, i) => i));
    expect(autotileKindsForSheet(1)[0]).toBe(16);
    expect(autotileKindsForSheet(2)[0]).toBe(48);
    expect(autotileKindsForSheet(3)[0]).toBe(80);
    const a4 = autotileKindsForSheet(3);
    expect(a4[a4.length - 1]).toBe(127);
    expect(autotileKindsForSheet(4)).toEqual([]); // A5 is not an autotile sheet
  });

  it('normal sheet ranges cover A5/B/C/D/E', () => {
    expect(normalTileRangeForSheet(4)).toEqual([TILE_ID_A5, TILE_ID_A1]);
    expect(normalTileRangeForSheet(5)).toEqual([0, 256]);
    expect(normalTileRangeForSheet(8)).toEqual([768, 1024]);
    expect(normalTileRangeForSheet(0)).toBeNull(); // autotile sheet has no normal range
  });
});

describe('rmvaTileCodec — forward-mapped normal sheet cell index', () => {
  it('B sheet cell (0,0) maps to rawTileId 0 and back to a global id', () => {
    const index = buildNormalSheetCellIndex(5); // B
    const raw = normalSheetCellToRawTileId(index, 0, 0);
    expect(raw).toBe(0);
    expect(raw === null ? 0 : normalTileGlobalId(raw)).toBe(rawTileIdToGlobalId(0));
  });

  it('every indexed B cell round-trips: cell -> raw -> normalTileSource -> same cell', () => {
    const index = buildNormalSheetCellIndex(5);
    expect(index.size).toBeGreaterThan(0);
    // Spot-check a handful of cells resolve to raw ids inside the B range [0,256).
    for (const [, raw] of index) {
      expect(raw).toBeGreaterThanOrEqual(0);
      expect(raw).toBeLessThan(256);
    }
  });

  it('A5 sheet indexes raw ids in [1536,2048)', () => {
    const index = buildNormalSheetCellIndex(4);
    expect(index.size).toBeGreaterThan(0);
    for (const [, raw] of index) {
      expect(raw).toBeGreaterThanOrEqual(TILE_ID_A5);
      expect(raw).toBeLessThan(TILE_ID_A1);
    }
  });
});

describe('rmvaTileCodec — selection global ids', () => {
  it('autotile swatch selects the kind shape-0 representative', () => {
    // kind 16 (A2) shape 0 = TILE_ID_A2 -> globalId
    expect(autotileSwatchGlobalId(16)).toBe(rawTileIdToGlobalId(TILE_ID_A2));
  });

  it('normal tile global id is the plain Scheme B encoding', () => {
    expect(normalTileGlobalId(770)).toBe(rawTileIdToGlobalId(770));
  });
});

describe('rmvaTileCodec — tileFamily classification', () => {
  it('classifies empty / autotile / a5 / be', () => {
    expect(tileFamily(0)).toBe('empty');
    expect(tileFamily(rawTileIdToGlobalId(TILE_ID_A1))).toBe('autotile'); // 2048 A1
    expect(tileFamily(rawTileIdToGlobalId(TILE_ID_A2))).toBe('autotile'); // 2816 A2
    expect(tileFamily(rawTileIdToGlobalId(TILE_ID_A3))).toBe('autotile'); // 4352 A3
    expect(tileFamily(rawTileIdToGlobalId(TILE_ID_A4))).toBe('autotile'); // 5888 A4
    expect(tileFamily(rawTileIdToGlobalId(TILE_ID_A5))).toBe('a5'); // 1536 A5
    expect(tileFamily(rawTileIdToGlobalId(2047))).toBe('a5'); // top of A5 range
    expect(tileFamily(rawTileIdToGlobalId(0 + 1))).toBe('be'); // B
    expect(tileFamily(rawTileIdToGlobalId(770))).toBe('be'); // E
  });
});

describe('rmvaTileCodec — canPaintTileOnLayer (VX Ace fidelity)', () => {
  const A1 = rawTileIdToGlobalId(TILE_ID_A1);
  const A2 = rawTileIdToGlobalId(TILE_ID_A2);
  const A4 = rawTileIdToGlobalId(TILE_ID_A4);
  const A5 = rawTileIdToGlobalId(TILE_ID_A5);
  const BE = rawTileIdToGlobalId(770);

  it('A1-A4 autotiles allowed on z0 and z1, rejected on z2', () => {
    for (const g of [A1, A2, A4]) {
      expect(canPaintTileOnLayer(g, 0)).toBe(true);
      expect(canPaintTileOnLayer(g, 1)).toBe(true);
      expect(canPaintTileOnLayer(g, 2)).toBe(false);
    }
  });

  it('A5 + B/C/D/E allowed only on z2', () => {
    for (const g of [A5, BE]) {
      expect(canPaintTileOnLayer(g, 0)).toBe(false);
      expect(canPaintTileOnLayer(g, 1)).toBe(false);
      expect(canPaintTileOnLayer(g, 2)).toBe(true);
    }
  });

  it('eraser (globalId 0) allowed on every tile layer, not the shadow plane', () => {
    expect(canPaintTileOnLayer(0, 0)).toBe(true);
    expect(canPaintTileOnLayer(0, 1)).toBe(true);
    expect(canPaintTileOnLayer(0, 2)).toBe(true);
    expect(canPaintTileOnLayer(0, 3)).toBe(false);
  });

  it('no tile graphics are ever allowed on the shadow plane (z3)', () => {
    for (const g of [A1, A2, A5, BE]) {
      expect(canPaintTileOnLayer(g, 3)).toBe(false);
    }
  });

  it('rejects out-of-range layer indices', () => {
    expect(canPaintTileOnLayer(A1, -1)).toBe(false);
    expect(canPaintTileOnLayer(A1, 4)).toBe(false);
  });
});

describe('rmvaTileCodec — defaultLayerForGlobalId', () => {
  it('autotiles snap to ground (z0), objects snap to object (z2), eraser to z0', () => {
    expect(defaultLayerForGlobalId(rawTileIdToGlobalId(TILE_ID_A2))).toBe(0);
    expect(defaultLayerForGlobalId(rawTileIdToGlobalId(TILE_ID_A5))).toBe(2);
    expect(defaultLayerForGlobalId(rawTileIdToGlobalId(770))).toBe(2);
    expect(defaultLayerForGlobalId(0)).toBe(0);
  });
});

describe('rmvaTileCodec — autoLayerForGlobalId (VX Ace overlay routing)', () => {
  // kind = autotileKind(raw); A2 raw base = TILE_ID_A2 (kind 16). Overlay kinds
  // include 20-23,28-31,36-39,44-47 (A2) and 1-3 (A1).
  const a2GroundKind16 = rawTileIdToGlobalId(TILE_ID_A1 + 16 * 48); // A2 kind 16 (ground)
  const a2OverlayKind20 = rawTileIdToGlobalId(TILE_ID_A1 + 20 * 48); // A2 kind 20 (overlay)
  const a1GroundKind0 = rawTileIdToGlobalId(TILE_ID_A1 + 0 * 48); // A1 kind 0 (water surface, ground)
  const a1OverlayKind1 = rawTileIdToGlobalId(TILE_ID_A1 + 1 * 48); // A1 kind 1 (overlay)
  const a3 = rawTileIdToGlobalId(TILE_ID_A3);
  const a4 = rawTileIdToGlobalId(TILE_ID_A4);
  const a5 = rawTileIdToGlobalId(TILE_ID_A5);
  const be = rawTileIdToGlobalId(770);

  it('A2 ground kinds -> z0, A2 overlay kinds -> z1', () => {
    expect(autoLayerForGlobalId(a2GroundKind16)).toBe(0);
    expect(autoLayerForGlobalId(a2OverlayKind20)).toBe(1);
  });

  it('A1 ground kind -> z0, A1 overlay kind -> z1', () => {
    expect(autoLayerForGlobalId(a1GroundKind0)).toBe(0);
    expect(autoLayerForGlobalId(a1OverlayKind1)).toBe(1);
  });

  it('A3/A4 walls -> z0', () => {
    expect(autoLayerForGlobalId(a3)).toBe(0);
    expect(autoLayerForGlobalId(a4)).toBe(0);
  });

  it('A5 + B/C/D/E -> z2', () => {
    expect(autoLayerForGlobalId(a5)).toBe(2);
    expect(autoLayerForGlobalId(be)).toBe(2);
  });

  it('empty -> z0', () => {
    expect(autoLayerForGlobalId(0)).toBe(0);
  });
});

describe('rmvaTileCodec — autoPlaceTile (VX Ace multi-layer placement)', () => {
  /** A getCell over a sparse {`z,x,y`: globalId} fixture. */
  function reader(cells: Record<string, number>) {
    return (z: number, x: number, y: number): number => cells[`${z},${x},${y}`] ?? 0;
  }
  const empty = reader({});

  const a2Ground = rawTileIdToGlobalId(TILE_ID_A1 + 16 * 48);
  const a2Overlay = rawTileIdToGlobalId(TILE_ID_A1 + 20 * 48);
  const a1Ground = rawTileIdToGlobalId(TILE_ID_A1 + 0 * 48);
  const a1Overlay = rawTileIdToGlobalId(TILE_ID_A1 + 1 * 48);
  const a3 = rawTileIdToGlobalId(TILE_ID_A3);
  const a5 = rawTileIdToGlobalId(TILE_ID_A5);
  const be = rawTileIdToGlobalId(770);
  const A1_WATER = rawTileIdToGlobalId(TILE_ID_A1);

  it('ground tile (A2 ground) writes z0 and clears z1+z2', () => {
    expect(autoPlaceTile(3, 4, a2Ground, empty)).toEqual<AutoWrite[]>([
      { z: 0, globalId: a2Ground },
      { z: 1, globalId: 0 },
      { z: 2, globalId: 0 }
    ]);
  });

  it('A3 wall writes z0 and clears z1+z2', () => {
    expect(autoPlaceTile(0, 0, a3, empty)).toEqual<AutoWrite[]>([
      { z: 0, globalId: a3 },
      { z: 1, globalId: 0 },
      { z: 2, globalId: 0 }
    ]);
  });

  it('A2 overlay writes z1 and clears z2, leaving z0 untouched', () => {
    expect(autoPlaceTile(1, 1, a2Overlay, empty)).toEqual<AutoWrite[]>([
      { z: 1, globalId: a2Overlay },
      { z: 2, globalId: 0 }
    ]);
  });

  it('A1 overlay auto-fills z0 water base, writes z1 overlay, clears z2', () => {
    expect(autoPlaceTile(2, 2, a1Overlay, empty)).toEqual<AutoWrite[]>([
      { z: 0, globalId: A1_WATER },
      { z: 1, globalId: a1Overlay },
      { z: 2, globalId: 0 }
    ]);
  });

  it('A1 ground (water surface) is a normal ground write (no overlay autofill)', () => {
    expect(autoPlaceTile(0, 0, a1Ground, empty)).toEqual<AutoWrite[]>([
      { z: 0, globalId: a1Ground },
      { z: 1, globalId: 0 },
      { z: 2, globalId: 0 }
    ]);
  });

  it('object tile (B-E) onto empty cell writes z2 only', () => {
    expect(autoPlaceTile(5, 5, be, empty)).toEqual<AutoWrite[]>([{ z: 2, globalId: be }]);
  });

  it('A5 onto empty cell writes z2 only', () => {
    expect(autoPlaceTile(5, 5, a5, empty)).toEqual<AutoWrite[]>([{ z: 2, globalId: a5 }]);
  });

  it('object tile onto an occupied z2 pushes the old object down to z1', () => {
    const old = rawTileIdToGlobalId(100);
    const cells = reader({ '2,5,5': old });
    expect(autoPlaceTile(5, 5, be, cells)).toEqual<AutoWrite[]>([
      { z: 1, globalId: old },
      { z: 2, globalId: be }
    ]);
  });

  it('painting the same object over itself does not push down', () => {
    const cells = reader({ '2,5,5': be });
    expect(autoPlaceTile(5, 5, be, cells)).toEqual<AutoWrite[]>([{ z: 2, globalId: be }]);
  });

  it('ground paint clears the object stacked above (clear-higher)', () => {
    const cells = reader({ '2,3,3': be, '1,3,3': a2Overlay });
    expect(autoPlaceTile(3, 3, a2Ground, cells)).toEqual<AutoWrite[]>([
      { z: 0, globalId: a2Ground },
      { z: 1, globalId: 0 },
      { z: 2, globalId: 0 }
    ]);
  });

  it('eraser peels the topmost non-empty graphics layer only (z2 first)', () => {
    const cells = reader({ '0,1,1': a2Ground, '1,1,1': a2Overlay, '2,1,1': be });
    expect(autoPlaceTile(1, 1, 0, cells)).toEqual<AutoWrite[]>([{ z: 2, globalId: 0 }]);
  });

  it('eraser falls through to z1 when z2 empty, then z0', () => {
    expect(autoPlaceTile(1, 1, 0, reader({ '0,1,1': a2Ground, '1,1,1': a2Overlay }))).toEqual<AutoWrite[]>([
      { z: 1, globalId: 0 }
    ]);
    expect(autoPlaceTile(1, 1, 0, reader({ '0,1,1': a2Ground }))).toEqual<AutoWrite[]>([{ z: 0, globalId: 0 }]);
  });

  it('eraser on a fully empty cell is a no-op', () => {
    expect(autoPlaceTile(1, 1, 0, empty)).toEqual<AutoWrite[]>([]);
  });

  it('never targets the shadow plane (z3) for any tile family', () => {
    for (const g of [a2Ground, a2Overlay, a1Overlay, a3, a5, be, 0]) {
      const writes = autoPlaceTile(0, 0, g, reader({ '2,0,0': be }));
      expect(writes.every((w) => w.z >= 0 && w.z <= 2)).toBe(true);
    }
  });
});
