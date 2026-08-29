/**
 * RPG Maker VX Ace smart-autotiling: compute a tile's SHAPE index from its
 * same-kind neighbors (the EDITOR side, inverse of the renderer's shape tables).
 *
 * Ported faithfully from Hudell's Cyclone Map Editor
 * (cyclone-engine/source/Map-Editor/src/plugin.js — Apache-2.0), which is a
 * production RPG Maker MV map editor that renders through the SAME corescript
 * `FLOOR_AUTOTILE_TABLE` / `WALL_AUTOTILE_TABLE` / `WATERFALL_AUTOTILE_TABLE`
 * that `rmvaAutotile.ts` already uses. Because the shape-index convention is
 * shared with those render tables, shapes produced here draw correctly when fed
 * back through `drawRmvaTile`.
 *
 * Shape index ranges: floor/ground 0..46 (the 47-row table; 47 in the render
 * table is unused/full), wall 0..15, waterfall 0..3.
 */

import {
  TILE_ID_A1,
  autotileKind,
  isAutotile,
  FLOOR_AUTOTILE_TABLE,
  WALL_AUTOTILE_TABLE,
  WATERFALL_AUTOTILE_TABLE,
  type ShapeEntry
} from './rmvaAutotile';

export type AutotileClass = 'floor' | 'wall' | 'waterfall';

/**
 * Single source of truth for which render table (and thus which shape algorithm)
 * an autotile `kind` uses. `resolveAutotile` (render) and `computeAutotileShape`
 * (paint) MUST agree on this — see autotileShape.spec.ts which cross-checks every
 * kind against `resolveAutotile().table` so the two can never diverge.
 *
 * Derived from the corescript tile-id layout:
 *   A1 kinds  0..15  — water/waterfall. Odd kinds >= 5 are waterfall; the rest
 *                      (sea/deep-water surfaces) use the floor table.
 *   A2 kinds 16..47  — ground autotiles (floor table).
 *   A3 kinds 48..79  — building outer walls (wall table).
 *   A4 kinds 80..127 — wall tops (floor) on even rows, wall sides (wall) on odd
 *                      rows, where row = floor(kind / 8).
 */
export function autotileKindClass(kind: number): AutotileClass {
  if (kind < 16) {
    // A1 — waterfall is the odd water columns (5, 7, 9, 11, 13, 15).
    if (kind >= 4 && kind % 2 === 1) return 'waterfall';
    return 'floor';
  }
  if (kind < 48) return 'floor'; // A2
  if (kind < 80) return 'wall'; // A3
  // A4 — alternating rows.
  const ty = Math.floor(kind / 8);
  return ty % 2 === 1 ? 'wall' : 'floor';
}

/** Resolve an autotile class to its render/shape table (reference-identical to rmvaAutotile's). */
export function classTable(cls: AutotileClass): readonly ShapeEntry[] {
  if (cls === 'wall') return WALL_AUTOTILE_TABLE;
  if (cls === 'waterfall') return WATERFALL_AUTOTILE_TABLE;
  return FLOOR_AUTOTILE_TABLE;
}

/**
 * 47-row floor/ground neighbor->shape table. Each row is the neighbor pattern
 * required for that shape, in config order [TL, T, TR, L, R, BL, B, BR]:
 *   true  = that neighbor MUST be the same kind (Cyclone `o`)
 *   false = that neighbor MUST NOT be the same kind (Cyclone `x`)
 *   undefined = don't care (Cyclone `_`)
 * Verbatim from Cyclone `autoTileShapeTable`.
 */
const o = true;
const x = false;
const _ = undefined;
const FLOOR_SHAPE_TABLE: readonly (readonly (boolean | undefined)[])[] = [
  [o, o, o, o, o, o, o, o], // 0
  [x, o, o, o, o, o, o, o], // 1
  [o, o, x, o, o, o, o, o], // 2
  [x, o, x, o, o, o, o, o], // 3
  [o, o, o, o, o, o, o, x], // 4
  [x, o, o, o, o, o, o, x], // 5
  [o, o, x, o, o, o, o, x], // 6
  [x, o, x, o, o, o, o, x], // 7
  [o, o, o, o, o, x, o, o], // 8
  [x, o, o, o, o, x, o, o], // 9
  [o, o, x, o, o, x, o, o], // 10
  [x, o, x, o, o, x, o, o], // 11
  [o, o, o, o, o, x, o, x], // 12
  [x, o, o, o, o, x, o, x], // 13
  [o, o, x, o, o, x, o, x], // 14
  [x, o, x, o, o, x, o, x], // 15
  [_, o, o, x, o, _, o, o], // 16
  [_, o, x, x, o, _, o, o], // 17
  [_, o, o, x, o, _, o, x], // 18
  [_, o, x, x, o, _, o, x], // 19
  [_, x, _, o, o, o, o, o], // 20
  [_, x, _, o, o, o, o, x], // 21
  [_, x, _, o, o, x, o, o], // 22
  [_, x, _, o, o, x, o, x], // 23
  [o, o, _, o, x, o, o, _], // 24
  [o, o, _, o, x, x, o, _], // 25
  [x, o, _, o, x, o, o, _], // 26
  [x, o, _, o, x, x, o, _], // 27
  [o, o, o, o, o, _, x, _], // 28
  [x, o, o, o, o, _, x, _], // 29
  [o, o, x, o, o, _, x, _], // 30
  [x, o, x, o, o, _, x, _], // 31
  [_, o, _, x, x, _, o, _], // 32
  [_, x, _, o, o, _, x, _], // 33
  [_, x, _, x, o, _, o, o], // 34
  [_, x, _, x, o, _, o, x], // 35
  [_, x, _, o, x, o, o, _], // 36
  [_, x, _, o, x, x, o, _], // 37
  [o, o, _, o, x, _, x, _], // 38
  [x, o, _, o, x, _, x, _], // 39
  [_, o, o, x, o, _, x, _], // 40
  [_, o, x, x, o, _, x, _], // 41
  [_, x, _, x, x, _, o, _], // 42
  [_, x, _, x, o, _, x, _], // 43
  [_, o, _, x, x, _, x, _], // 44
  [_, x, _, o, x, _, x, _], // 45
  [_, x, _, x, x, _, x, _] // 46
];

/**
 * Map a floor/ground 8-neighbor configuration to a shape 0..46. `config` is in
 * order [TL, T, TR, L, R, BL, B, BR]; each entry is true when that neighbor is
 * the same kind (or, at the map border, treated as same — see {@link floorMatch}).
 * Direct port of Cyclone `getShapeForConfiguration` (first matching row wins;
 * fully-isolated falls through to 46).
 */
export function floorShapeFromConfig(config: readonly boolean[]): number {
  for (let shape = 0; shape < FLOOR_SHAPE_TABLE.length; shape++) {
    const row = FLOOR_SHAPE_TABLE[shape];
    let valid = true;
    for (let i = 0; i < config.length; i++) {
      const c = row[i];
      if (c === true && !config[i]) {
        valid = false;
        break;
      }
      if (c === false && config[i]) {
        valid = false;
        break;
      }
    }
    if (valid) return shape;
  }
  return 46;
}

/** Waterfall shape 0..3 from horizontal same-kind neighbors. Port of Cyclone `getWaterfallShapeForPosition`. */
export function waterfallShape(left: boolean, right: boolean): number {
  if (left && right) return 0;
  if (left) return 1;
  if (right) return 2;
  return 3;
}

/**
 * Wall shape 0..15 from vertical neighbors + the column type. `columnType`:
 *   0 = right column only, 1 = both columns, 2 = left column only, 3 = neither.
 * Port of Cyclone `getWallShapeForPosition`.
 */
export function wallShape(above: boolean, below: boolean, columnType: 0 | 1 | 2 | 3): number {
  let shape: number;
  if (above && below) shape = 0;
  else if (above) shape = 8;
  else if (below) shape = 2;
  else shape = 10;

  if (columnType === 0) shape += 1;
  else if (columnType === 2) shape += 4;
  else if (columnType === 3) shape += 5;
  return shape;
}

/**
 * Probe the raw RMVA tileId at a cell offset relative to the one being shaped.
 * Returns `null` for cells outside the map. The shape engine applies the
 * RPG-Maker out-of-bounds policy itself (floor treats OOB as matching; wall and
 * waterfall treat OOB as empty), so callers just report the stored tile or null.
 */
export type RawTileProbe = (dx: number, dy: number) => number | null;

/** corescript `Tilemap.isSameKindTile`: same autotile kind, or exact id match for non-autotiles. */
function isSameKind(centerRaw: number, otherRaw: number): boolean {
  if (isAutotile(centerRaw) && isAutotile(otherRaw)) {
    return autotileKind(centerRaw) === autotileKind(otherRaw);
  }
  return centerRaw === otherRaw;
}

// A1 waterfall kinds that Cyclone treats as "special" so a floor tile beside them
// does not draw a border against them (Cyclone `isAutotileMatch` specialTiles).
const FLOOR_SPECIAL_KINDS = new Set([5, 7, 13]);

/** Floor neighbor match: OOB matches; same-kind matches; a special/non-special pair matches. */
function floorMatch(centerRaw: number, neighbor: number | null): boolean {
  if (neighbor === null) return true; // out of bounds -> match (no border at map edge)
  if (isSameKind(centerRaw, neighbor)) return true;
  const leftKind = autotileKind(centerRaw);
  const rightKind = isAutotile(neighbor) ? autotileKind(neighbor) : -1;
  if (FLOOR_SPECIAL_KINDS.has(leftKind) !== FLOOR_SPECIAL_KINDS.has(rightKind)) return true;
  return false;
}

/** Wall/waterfall neighbor match: OOB is empty (tile 0), so never the same kind. */
function wallMatch(centerRaw: number, neighbor: number | null): boolean {
  if (neighbor === null) return false;
  return isSameKind(centerRaw, neighbor);
}

/** Port of Cyclone `getWallColumnTypeForPosition` — scans the contiguous vertical run. */
function computeWallColumnType(centerRaw: number, probe: RawTileProbe): 0 | 1 | 2 | 3 {
  let hasLeft = true;
  let hasRight = true;

  const checkRow = (dy: number, sameCenter: boolean): void => {
    const left = wallMatch(centerRaw, probe(-1, dy));
    const right = wallMatch(centerRaw, probe(1, dy));
    if (sameCenter) {
      if (!left) hasLeft = false;
      if (!right) hasRight = false;
    } else {
      if (left) hasLeft = false;
      if (right) hasRight = false;
    }
  };

  // Downward from the painted cell while the center column stays the same kind.
  for (let dy = 0; ; dy++) {
    const center = probe(0, dy);
    if (center === null) break;
    const sameCenter = wallMatch(centerRaw, center);
    checkRow(dy, sameCenter);
    if (!sameCenter) break;
  }
  // Upward from just above the painted cell.
  for (let dy = -1; ; dy--) {
    const center = probe(0, dy);
    if (center === null) break;
    const sameCenter = wallMatch(centerRaw, center);
    checkRow(dy, sameCenter);
    if (!sameCenter) break;
  }

  if (hasLeft) return hasRight ? 1 : 2;
  if (hasRight) return 0;
  return 3;
}

/**
 * Compute the autotile shape for a painted cell from its neighbors. `centerRaw`
 * is the painted raw RMVA tileId (>= TILE_ID_A1); `probe` reads neighbor raw
 * tileIds. Returns the shape index for the cell's class (floor 0..46, wall 0..15,
 * waterfall 0..3). Combine with the kind via {@link applyShape}.
 */
export function computeAutotileShape(centerRaw: number, probe: RawTileProbe): number {
  const kind = autotileKind(centerRaw);
  const cls = autotileKindClass(kind);

  if (cls === 'waterfall') {
    return waterfallShape(wallMatch(centerRaw, probe(-1, 0)), wallMatch(centerRaw, probe(1, 0)));
  }

  if (cls === 'wall') {
    const above = wallMatch(centerRaw, probe(0, -1));
    const below = wallMatch(centerRaw, probe(0, 1));
    return wallShape(above, below, computeWallColumnType(centerRaw, probe));
  }

  const config: boolean[] = [
    floorMatch(centerRaw, probe(-1, -1)), // TL
    floorMatch(centerRaw, probe(0, -1)), // T
    floorMatch(centerRaw, probe(1, -1)), // TR
    floorMatch(centerRaw, probe(-1, 0)), // L
    floorMatch(centerRaw, probe(1, 0)), // R
    floorMatch(centerRaw, probe(-1, 1)), // BL
    floorMatch(centerRaw, probe(0, 1)), // B
    floorMatch(centerRaw, probe(1, 1)) // BR
  ];
  return floorShapeFromConfig(config);
}

/** Replace a raw autotile id's shape while keeping its kind: TILE_ID_A1 + kind*48 + shape. */
export function applyShape(rawTileId: number, shape: number): number {
  const kind = autotileKind(rawTileId);
  return TILE_ID_A1 + kind * 48 + shape;
}
