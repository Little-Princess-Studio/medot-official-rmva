/**
 * Single source of truth for every RMVA tile-id transform used by the unified
 * palette + smart painter + renderer. Centralizing this kills the class of bug
 * where the palette hand-rolls an encoding that disagrees with the renderer
 * (the old RmvaMapEditor private palette emitted a flat sheet-slot id while its
 * renderer decoded a stride-48 id — its own painting was broken).
 *
 * Two id spaces, both `tsIndex * 100000 + localId`:
 *   - rawTileId: the RPG Maker VX Ace tile id (0..8191). Autotiles >= 2048.
 *   - globalId (Scheme B): how Medot stores a cell —
 *       `floor(rawTileId / 48) * 100000 + (rawTileId % 48)`.
 *     A lossless bijection with stride 48 (see mapImport.translateTileId /
 *     mapExport.rmvaTileId — the .rvdata2 round-trip depends on it).
 *
 * IMPORTANT (bijection trap): one autotile `kind` straddles two tsIndex values
 * (TILE_ID_A1=2048, 2048 % 48 = 32). NEVER infer kind/shape from a globalId's
 * tsIndex/localId split — always `globalIdToRawTileId` then `autotileKind` /
 * `autotileShape`. This module is the only place raw id arithmetic lives.
 */

import {
  TILE_ID_A1,
  TILE_ID_A2,
  TILE_ID_A3,
  TILE_ID_A5,
  TILE_W,
  TILE_H,
  SHEET_A5,
  isAutotile,
  autotileKind,
  normalTileSource,
  globalIdToRmvaTileId
} from './rmvaAutotile';

const GLOBAL_TILE_STRIDE = 100000;
const RMVA_TILE_STRIDE = 48;

/** rawTileId -> Medot globalId (Scheme B). Inverse of {@link globalIdToRawTileId}. */
export function rawTileIdToGlobalId(rawTileId: number): number {
  if (rawTileId <= 0) return 0;
  const tsIndex = Math.floor(rawTileId / RMVA_TILE_STRIDE);
  const localId = rawTileId % RMVA_TILE_STRIDE;
  return tsIndex * GLOBAL_TILE_STRIDE + localId;
}

/** Medot globalId (Scheme B) -> rawTileId. Re-exported from the renderer so there is ONE inverse. */
export const globalIdToRawTileId = globalIdToRmvaTileId;

/** A palette tab: one of the 9 RMVA sheets, in `@tileset_names` order. */
export interface PaletteSheetDef {
  /** Sheet slot 0..8 = [A1,A2,A3,A4,A5,B,C,D,E]; indexes the resolved sheet image array. */
  slot: number;
  /** Display label shown on the tab. */
  label: string;
  /** Autotile sheets show one swatch per kind; normal sheets show the raw image grid. */
  kind: 'autotile' | 'normal';
}

export const PALETTE_SHEETS: readonly PaletteSheetDef[] = [
  { slot: 0, label: 'A1', kind: 'autotile' },
  { slot: 1, label: 'A2', kind: 'autotile' },
  { slot: 2, label: 'A3', kind: 'autotile' },
  { slot: 3, label: 'A4', kind: 'autotile' },
  { slot: 4, label: 'A5', kind: 'normal' },
  { slot: 5, label: 'B', kind: 'normal' },
  { slot: 6, label: 'C', kind: 'normal' },
  { slot: 7, label: 'D', kind: 'normal' },
  { slot: 8, label: 'E', kind: 'normal' }
];

/** Number of swatch columns for an autotile sheet (kinds are laid out 8 across, as on the sheet). */
export const AUTOTILE_SWATCH_COLS = 8;

/**
 * The autotile kinds that belong to a given autotile sheet slot. Derived from the
 * corescript tile-id boundaries: A1 kinds 0..15, A2 16..47, A3 48..79, A4 80..127.
 */
export function autotileKindsForSheet(slot: number): number[] {
  let lo: number;
  let hi: number;
  switch (slot) {
    case 0: lo = 0; hi = 16; break; // A1
    case 1: lo = 16; hi = 48; break; // A2
    case 2: lo = 48; hi = 80; break; // A3
    case 3: lo = 80; hi = 128; break; // A4
    default: return [];
  }
  const kinds: number[] = [];
  for (let k = lo; k < hi; k++) kinds.push(k);
  return kinds;
}

/** The rawTileId [start, end) range that renders onto a given normal sheet slot. */
export function normalTileRangeForSheet(slot: number): [number, number] | null {
  switch (slot) {
    case SHEET_A5: return [TILE_ID_A5, TILE_ID_A1]; // A5: 1536..2047
    case 5: return [0, 256]; // B
    case 6: return [256, 512]; // C
    case 7: return [512, 768]; // D
    case 8: return [768, 1024]; // E
    default: return null;
  }
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

/**
 * Build a `"col,row" -> rawTileId` index for a normal sheet by FORWARD-mapping
 * every rawTileId in the sheet's range through `normalTileSource` and binning by
 * its pixel cell. This is the inversion-free way to turn a palette click into a
 * rawTileId (Oracle: forward-map, never hand-roll the inverse).
 */
export function buildNormalSheetCellIndex(slot: number): Map<string, number> {
  const index = new Map<string, number>();
  const range = normalTileRangeForSheet(slot);
  if (!range) return index;
  for (let raw = range[0]; raw < range[1]; raw++) {
    const { setNumber, sx, sy } = normalTileSource(raw);
    if (setNumber !== slot) continue; // only cells that actually render to this sheet
    const col = Math.floor(sx / TILE_W);
    const row = Math.floor(sy / TILE_H);
    index.set(cellKey(col, row), raw);
  }
  return index;
}

/** Look up the rawTileId at a normal-sheet cell, or null if that cell is empty. */
export function normalSheetCellToRawTileId(
  index: Map<string, number>,
  col: number,
  row: number
): number | null {
  const raw = index.get(cellKey(col, row));
  return raw === undefined ? null : raw;
}

/** globalId to select when the user clicks an autotile kind swatch (shape 0 = interior representative). */
export function autotileSwatchGlobalId(kind: number): number {
  return rawTileIdToGlobalId(TILE_ID_A1 + kind * RMVA_TILE_STRIDE);
}

/** globalId to select when the user clicks a normal tile. */
export function normalTileGlobalId(rawTileId: number): number {
  return rawTileIdToGlobalId(rawTileId);
}

/** Broad tile family used to decide which z-plane a tile may be stored on. */
export type TileFamily = 'empty' | 'autotile' | 'a5' | 'be';

/**
 * Classify a stored Medot globalId into its broad RMVA tile family. The family —
 * not the individual tileId — determines the valid storage layer(s).
 */
export function tileFamily(globalId: number): TileFamily {
  if (globalId <= 0) return 'empty';
  const raw = globalIdToRawTileId(globalId);
  if (isAutotile(raw)) return 'autotile'; // A1-A4: raw 2048..8191
  if (raw >= TILE_ID_A5 && raw < TILE_ID_A1) return 'a5'; // A5: raw 1536..2047
  if (raw > 0 && raw < TILE_ID_A5) return 'be'; // B/C/D/E + below A5: raw 1..1535
  return 'be';
}

/** The RMVA tile layer indices that are graphics layers (z0/z1/z2); 3 is shadow. */
export const TILE_LAYER_GROUND = 0;
export const TILE_LAYER_MASK = 1;
export const TILE_LAYER_OBJECT = 2;
export const TILE_LAYER_SHADOW = 3;

/**
 * VX Ace tile→layer fidelity rule (Option 2, broad-kind). Verified against the
 * RGSS3 layer model and a real Map001 dump:
 *   - A1-A4 autotiles are stored on the LOWER planes z0 (ground) and z1 (mask).
 *     (A2 overlays/A3-A4 upper halves legitimately live on z1; choosing z0 vs z1
 *     per-subtype needs tileset @flags, deferred — so BOTH are allowed.)
 *   - A5 + B/C/D/E object tiles are stored on the OBJECT plane z2.
 *   - The eraser (globalId 0) is allowed on any tile layer.
 *   - The shadow plane (z3) never holds tile graphics (handled separately).
 *
 * This is a superset for the ambiguous A-autotile planes, so it never rejects a
 * tile/layer combination that real VX Ace data contains; it only blocks
 * combinations VX Ace would not produce (A-tiles on z2; A5/B-E on z0/z1).
 */
export function canPaintTileOnLayer(globalId: number, layerIndex: number): boolean {
  // Eraser clears any tile layer (but not via the shadow-graphics path).
  if (globalId === 0) return layerIndex >= 0 && layerIndex <= TILE_LAYER_OBJECT;
  // Only the three graphics layers accept tile ids; the shadow plane does not.
  if (layerIndex < 0 || layerIndex > TILE_LAYER_OBJECT) return false;

  const family = tileFamily(globalId);
  if (family === 'autotile') {
    return layerIndex === TILE_LAYER_GROUND || layerIndex === TILE_LAYER_MASK;
  }
  if (family === 'a5' || family === 'be') {
    return layerIndex === TILE_LAYER_OBJECT;
  }
  return false;
}

/** The single canonical layer a freshly-selected tile should snap the active layer to. */
export function defaultLayerForGlobalId(globalId: number): number {
  if (globalId === 0) return TILE_LAYER_GROUND;
  const family = tileFamily(globalId);
  if (family === 'autotile') return TILE_LAYER_GROUND;
  return TILE_LAYER_OBJECT; // a5 / be
}

// ---------------------------------------------------------------------------
// VX Ace AUTOMATIC layer placement
// ---------------------------------------------------------------------------

/**
 * Autotile kinds that VX Ace places on the MASK layer (z1) instead of the
 * ground layer (z0): A1 overlay variants (kinds 1-3) and the A2 overlay groups
 * (trees, mountains, bush, fence, etc.). Ported verbatim from Hudell's Cyclone
 * Map Editor `highLayerAutotiles`; MV and VX Ace share the autotile-kind layout.
 */
export const HIGH_LAYER_AUTOTILE_KINDS: ReadonlySet<number> = new Set([
  1, 2, 3,
  20, 21, 22, 23,
  28, 29, 30, 31,
  36, 37, 38, 39,
  44, 45, 46, 47
]);

/** True when the raw tileId is an A1 autotile (animated water / waterfall). */
function isA1Raw(raw: number): boolean {
  return raw >= TILE_ID_A1 && raw < TILE_ID_A2;
}

/**
 * The z-plane VX Ace auto-assigns a tile to (0=ground, 1=mask, 2=object). Unlike
 * {@link defaultLayerForGlobalId}, this routes A1/A2 OVERLAY autotiles to z1 (the
 * mask layer) per the VX Ace rules — matching real map data where A2 overlays
 * (trees/mountains/bush) live on z1 above the z0 ground.
 */
export function autoLayerForGlobalId(globalId: number): number {
  if (globalId <= 0) return TILE_LAYER_GROUND;
  const raw = globalIdToRawTileId(globalId);

  // A5 + B/C/D/E objects -> object layer.
  if (!isAutotile(raw)) return TILE_LAYER_OBJECT;

  // A3/A4 walls -> ground layer.
  if (raw >= TILE_ID_A3) return TILE_LAYER_GROUND;

  // A1/A2: overlay kinds -> mask (z1), ground kinds -> ground (z0).
  const kind = autotileKind(raw);
  return HIGH_LAYER_AUTOTILE_KINDS.has(kind) ? TILE_LAYER_MASK : TILE_LAYER_GROUND;
}

/** One layer write produced by {@link autoPlaceTile}. */
export interface AutoWrite {
  /** Graphics layer 0/1/2 (never the shadow plane). */
  z: number;
  /** globalId to write (0 clears the cell). */
  globalId: number;
}

/** Reads the current globalId at a graphics layer for a cell (0 if empty). */
export type AutoCellReader = (z: number, x: number, y: number) => number;

/**
 * Plan the VX Ace automatic multi-layer placement for painting `globalId` at
 * (x, y). Returns the exact set of graphics-layer writes — never touching the
 * shadow plane. Adapted from Cyclone's `getItemsToChange` to VX Ace's 3 tile
 * layers (z0/z1/z2):
 *
 *   - A1/A2 ground, A3/A4  -> write z0, clear z1, clear z2.
 *   - A2 overlay           -> write z1, clear z2 (z0 ground left intact).
 *   - A1 overlay           -> write z0 = A1 water base, write z1 = overlay, clear z2.
 *   - A5 + B/C/D/E         -> write z2; if z2 already had a tile, push it down to z1.
 *   - Eraser (globalId 0)  -> clear ONLY the topmost non-empty graphics layer.
 *
 * The "clear higher" rule means painting a ground tile in auto mode wipes the
 * mask/object tiles stacked above that cell — matching VX Ace's single-selection
 * "this cell becomes this terrain" behaviour.
 */
export function autoPlaceTile(
  x: number,
  y: number,
  globalId: number,
  getCell: AutoCellReader
): AutoWrite[] {
  // Eraser: peel the topmost non-empty graphics layer only.
  if (globalId === 0) {
    for (const z of [TILE_LAYER_OBJECT, TILE_LAYER_MASK, TILE_LAYER_GROUND]) {
      if (getCell(z, x, y) !== 0) return [{ z, globalId: 0 }];
    }
    return [];
  }

  const raw = globalIdToRawTileId(globalId);
  const targetZ = autoLayerForGlobalId(globalId);

  if (targetZ === TILE_LAYER_GROUND) {
    return [
      { z: TILE_LAYER_GROUND, globalId },
      { z: TILE_LAYER_MASK, globalId: 0 },
      { z: TILE_LAYER_OBJECT, globalId: 0 }
    ];
  }

  if (targetZ === TILE_LAYER_MASK) {
    const writes: AutoWrite[] = [];
    // A1 overlays (waterfalls) need their water base auto-filled on z0.
    if (isA1Raw(raw)) {
      writes.push({ z: TILE_LAYER_GROUND, globalId: rawTileIdToGlobalId(TILE_ID_A1) });
    }
    writes.push({ z: TILE_LAYER_MASK, globalId });
    writes.push({ z: TILE_LAYER_OBJECT, globalId: 0 });
    return writes;
  }

  // targetZ === object (A5 / B-E). Push an existing object down to the mask layer.
  const writes: AutoWrite[] = [];
  const oldTop = getCell(TILE_LAYER_OBJECT, x, y);
  if (oldTop !== 0 && oldTop !== globalId) {
    writes.push({ z: TILE_LAYER_MASK, globalId: oldTop });
  }
  writes.push({ z: TILE_LAYER_OBJECT, globalId });
  return writes;
}
