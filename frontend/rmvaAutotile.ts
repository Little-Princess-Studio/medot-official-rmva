/**
 * RPG Maker VX Ace (RGSS3) tile rendering — autotile decoding + normal-tile blit.
 *
 * Ported from the authoritative RPG Maker MV corescript Tilemap class
 * (rpgtkoolmv/corescript js/rpg_core/Tilemap.js, SHA 182e3144...). MV uses the
 * SAME autotile algorithm as VX Ace; the only differences are pixel sizes:
 *   - tile = 32px (MV: 48px), quarter-tile = 16px (MV: 24px).
 *
 * A map cell stores a tileId. tileId >= 2048 are AUTOTILES (A1-A4) assembled
 * from 4 quarter-tiles per the 48/16/4-entry shape tables; 1536..2047 are A5
 * normal tiles; 0..1023 are B/C/D/E normal tiles. The 9 tileset sheets are
 * indexed [A1,A2,A3,A4,A5,B,C,D,E] (matching RPG::Tileset @tileset_names order).
 */

export const TILE_W = 32;
export const TILE_H = 32;
const W1 = TILE_W / 2; // 16 — quarter-tile width
const H1 = TILE_H / 2; // 16 — quarter-tile height

export const TILE_ID_A5 = 1536;
export const TILE_ID_A1 = 2048;
export const TILE_ID_A2 = 2816;
export const TILE_ID_A3 = 4352;
export const TILE_ID_A4 = 5888;
export const TILE_ID_MAX = 8192;

/** Sheet slot order matching RPG::Tileset @tileset_names. */
export const SHEET_A1 = 0;
export const SHEET_A2 = 1;
export const SHEET_A3 = 2;
export const SHEET_A4 = 3;
export const SHEET_A5 = 4;
export const SHEET_B = 5;
export const SHEET_C = 6;
export const SHEET_D = 7;
export const SHEET_E = 8;

type Quad = readonly [number, number];
export type ShapeEntry = readonly [Quad, Quad, Quad, Quad];

// 48-entry floor autotile table: each shape -> [TL, TR, BL, BR] quarter-tile coords.
export const FLOOR_AUTOTILE_TABLE: readonly ShapeEntry[] = [
  [[2, 4], [1, 4], [2, 3], [1, 3]], [[2, 0], [1, 4], [2, 3], [1, 3]],
  [[2, 4], [3, 0], [2, 3], [1, 3]], [[2, 0], [3, 0], [2, 3], [1, 3]],
  [[2, 4], [1, 4], [2, 3], [3, 1]], [[2, 0], [1, 4], [2, 3], [3, 1]],
  [[2, 4], [3, 0], [2, 3], [3, 1]], [[2, 0], [3, 0], [2, 3], [3, 1]],
  [[2, 4], [1, 4], [2, 1], [1, 3]], [[2, 0], [1, 4], [2, 1], [1, 3]],
  [[2, 4], [3, 0], [2, 1], [1, 3]], [[2, 0], [3, 0], [2, 1], [1, 3]],
  [[2, 4], [1, 4], [2, 1], [3, 1]], [[2, 0], [1, 4], [2, 1], [3, 1]],
  [[2, 4], [3, 0], [2, 1], [3, 1]], [[2, 0], [3, 0], [2, 1], [3, 1]],
  [[0, 4], [1, 4], [0, 3], [1, 3]], [[0, 4], [3, 0], [0, 3], [1, 3]],
  [[0, 4], [1, 4], [0, 3], [3, 1]], [[0, 4], [3, 0], [0, 3], [3, 1]],
  [[2, 2], [1, 2], [2, 3], [1, 3]], [[2, 2], [1, 2], [2, 3], [3, 1]],
  [[2, 2], [1, 2], [2, 1], [1, 3]], [[2, 2], [1, 2], [2, 1], [3, 1]],
  [[2, 4], [3, 4], [2, 3], [3, 3]], [[2, 4], [3, 4], [2, 1], [3, 3]],
  [[2, 0], [3, 4], [2, 3], [3, 3]], [[2, 0], [3, 4], [2, 1], [3, 3]],
  [[2, 4], [1, 4], [2, 5], [1, 5]], [[2, 0], [1, 4], [2, 5], [1, 5]],
  [[2, 4], [3, 0], [2, 5], [1, 5]], [[2, 0], [3, 0], [2, 5], [1, 5]],
  [[0, 4], [3, 4], [0, 3], [3, 3]], [[2, 2], [1, 2], [2, 5], [1, 5]],
  [[0, 2], [1, 2], [0, 3], [1, 3]], [[0, 2], [1, 2], [0, 3], [3, 1]],
  [[2, 2], [3, 2], [2, 3], [3, 3]], [[2, 2], [3, 2], [2, 1], [3, 3]],
  [[2, 4], [3, 4], [2, 5], [3, 5]], [[2, 0], [3, 4], [2, 5], [3, 5]],
  [[0, 4], [1, 4], [0, 5], [1, 5]], [[0, 4], [3, 0], [0, 5], [1, 5]],
  [[0, 2], [3, 2], [0, 3], [3, 3]], [[0, 2], [1, 2], [0, 5], [1, 5]],
  [[0, 4], [3, 4], [0, 5], [3, 5]], [[2, 2], [3, 2], [2, 5], [3, 5]],
  [[0, 2], [3, 2], [0, 5], [3, 5]], [[0, 0], [1, 0], [0, 1], [1, 1]]
];

// 16-entry wall autotile table (A3, and odd rows of A4).
export const WALL_AUTOTILE_TABLE: readonly ShapeEntry[] = [
  [[2, 2], [1, 2], [2, 1], [1, 1]], [[0, 2], [1, 2], [0, 1], [1, 1]],
  [[2, 0], [1, 0], [2, 1], [1, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[2, 2], [3, 2], [2, 1], [3, 1]], [[0, 2], [3, 2], [0, 1], [3, 1]],
  [[2, 0], [3, 0], [2, 1], [3, 1]], [[0, 0], [3, 0], [0, 1], [3, 1]],
  [[2, 2], [1, 2], [2, 3], [1, 3]], [[0, 2], [1, 2], [0, 3], [1, 3]],
  [[2, 0], [1, 0], [2, 3], [1, 3]], [[0, 0], [1, 0], [0, 3], [1, 3]],
  [[2, 2], [3, 2], [2, 3], [3, 3]], [[0, 2], [3, 2], [0, 3], [3, 3]],
  [[2, 0], [3, 0], [2, 3], [3, 3]], [[0, 0], [3, 0], [0, 3], [3, 3]]
];

// 4-entry waterfall autotile table (odd A1 kinds).
export const WATERFALL_AUTOTILE_TABLE: readonly ShapeEntry[] = [
  [[2, 0], [1, 0], [2, 1], [1, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[2, 0], [3, 0], [2, 1], [3, 1]], [[0, 0], [3, 0], [0, 1], [3, 1]]
];

export function isAutotile(tileId: number): boolean {
  return tileId >= TILE_ID_A1 && tileId < TILE_ID_MAX;
}

/**
 * Tile-id encoding bridge. The map importer stores each non-shadow cell as a
 * Medot `globalId = floor(rawTileId / 48) * 100000 + (rawTileId % 48)` (see
 * mapImport.ts translateTileId / mapExport.ts rmvaTileId — a lossless bijection
 * with stride 48). The renderer needs the ORIGINAL RMVA tileId to decode
 * autotiles, so it inverts that here. Shadow-layer values are raw and bypass this.
 */
const GLOBAL_TILE_STRIDE = 100000;
const RMVA_TILE_STRIDE = 48;

export function globalIdToRmvaTileId(globalId: number): number {
  if (globalId <= 0) return 0;
  const tsIndex = Math.floor(globalId / GLOBAL_TILE_STRIDE);
  const localId = globalId % GLOBAL_TILE_STRIDE;
  return tsIndex * RMVA_TILE_STRIDE + localId;
}

export function autotileKind(tileId: number): number {
  return Math.floor((tileId - TILE_ID_A1) / 48);
}

export function autotileShape(tileId: number): number {
  return (tileId - TILE_ID_A1) % 48;
}

interface AutotilePlacement {
  setNumber: number;
  bx: number;
  by: number;
  table: readonly ShapeEntry[];
}

// Animated-water surface phase per frame; hoisted to module scope so the hot
// render path does not allocate a fresh array on every autotile cell.
const WATER_ANIMATION_FRAMES = [0, 1, 2, 1] as const;

/**
 * Resolve which sheet + sub-block + shape-table an autotile uses. `animFrame`
 * drives animated water/waterfall (0..2 cycle); pass 0 for a static editor view.
 */
export function resolveAutotile(tileId: number, animFrame = 0): AutotilePlacement {
  const kind = autotileKind(tileId);
  const tx = kind % 8;
  const ty = Math.floor(kind / 8);
  const waterSurface = WATER_ANIMATION_FRAMES[animFrame % 4];

  let table: readonly ShapeEntry[] = FLOOR_AUTOTILE_TABLE;
  let setNumber: number;
  let bx: number;
  let by: number;

  if (tileId < TILE_ID_A2) {
    // A1 — animated water + waterfall.
    setNumber = SHEET_A1;
    if (kind === 0) {
      bx = waterSurface * 2;
      by = 0;
    } else if (kind === 1) {
      bx = waterSurface * 2;
      by = 3;
    } else if (kind === 2) {
      bx = 6;
      by = 0;
    } else if (kind === 3) {
      bx = 6;
      by = 3;
    } else {
      bx = Math.floor(tx / 4) * 8;
      by = ty * 6 + (Math.floor(tx / 2) % 2) * 3;
      if (kind % 2 === 0) {
        bx += waterSurface * 2;
      } else {
        bx += 6;
        table = WATERFALL_AUTOTILE_TABLE;
        by += animFrame % 3;
      }
    }
  } else if (tileId < TILE_ID_A3) {
    // A2 — ground autotiles (floor table).
    setNumber = SHEET_A2;
    bx = tx * 2;
    by = (ty - 2) * 3;
  } else if (tileId < TILE_ID_A4) {
    // A3 — building outer walls (wall table).
    setNumber = SHEET_A3;
    bx = tx * 2;
    by = (ty - 6) * 2;
    table = WALL_AUTOTILE_TABLE;
  } else {
    // A4 — wall tops (floor table) + wall sides (wall table) on alternating rows.
    setNumber = SHEET_A4;
    bx = tx * 2;
    by = Math.floor((ty - 10) * 2.5 + (ty % 2 === 1 ? 0.5 : 0));
    if (ty % 2 === 1) {
      table = WALL_AUTOTILE_TABLE;
    }
  }

  return { setNumber, bx, by, table };
}

/** Source rect (sx, sy, w, h) for a normal (non-autotile) tile within its sheet. */
export function normalTileSource(tileId: number): { setNumber: number; sx: number; sy: number } {
  let setNumber: number;
  if (tileId >= TILE_ID_A5 && tileId < TILE_ID_A1) {
    setNumber = SHEET_A5;
  } else {
    setNumber = SHEET_B + Math.floor(tileId / 256);
  }
  const sx = ((Math.floor(tileId / 128) % 2) * 8 + (tileId % 8)) * TILE_W;
  const sy = (Math.floor((tileId % 256) / 8) % 16) * TILE_H;
  return { setNumber, sx, sy };
}

/**
 * Draw a single tile (autotile or normal) at canvas cell (dx, dy) in pixels.
 * `sheets` is indexed by sheet slot (0..8); a missing sheet is skipped.
 * Returns true if anything was drawn.
 */
export function drawRmvaTile(
  ctx: CanvasRenderingContext2D,
  sheets: (HTMLImageElement | undefined)[],
  tileId: number,
  dx: number,
  dy: number,
  animFrame = 0
): boolean {
  if (tileId <= 0) return false;

  if (isAutotile(tileId)) {
    const { setNumber, bx, by, table } = resolveAutotile(tileId, animFrame);
    const sheet = sheets[setNumber];
    if (!sheet || sheet.width <= 0) return false;
    const shape = autotileShape(tileId);
    const entry = table[shape];
    if (!entry) return false;

    for (let i = 0; i < 4; i++) {
      const [qsx, qsy] = entry[i];
      const sx = (bx * 2 + qsx) * W1;
      const sy = (by * 2 + qsy) * H1;
      const ddx = dx + (i % 2) * W1;
      const ddy = dy + Math.floor(i / 2) * H1;
      ctx.drawImage(sheet, sx, sy, W1, H1, ddx, ddy, W1, H1);
    }
    return true;
  }

  const { setNumber, sx, sy } = normalTileSource(tileId);
  const sheet = sheets[setNumber];
  if (!sheet || sheet.width <= 0) return false;
  ctx.drawImage(sheet, sx, sy, TILE_W, TILE_H, dx, dy, TILE_W, TILE_H);
  return true;
}
