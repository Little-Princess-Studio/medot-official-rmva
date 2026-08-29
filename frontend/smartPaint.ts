/**
 * Smart autotile painting engine (pure logic, no Vue/canvas — see
 * smartPaint.spec.ts). Operates over a {@link TileGrid} of stored Medot globalIds
 * (Scheme B). Placing/erasing a cell re-derives the correct autotile SHAPE for
 * that cell and every affected neighbor, so painted autotiles connect exactly
 * like the RPG Maker editor.
 *
 * Invariant (Oracle): never interleave kind-writes and shape-reads across cells.
 * Every operation is two-pass — Pass 1 writes the selected globalIds (the "kind"
 * carriers), Pass 2 reshapes the dirty cells PLUS their 8-neighbours, reading the
 * now-final kinds. Reshape only rewrites cells that currently hold an autotile,
 * so placing a normal tile / erasing still correctly reshapes autotile neighbours
 * that lost or gained a same-kind neighbour.
 */

import { isAutotile, autotileKind } from './rmvaAutotile';
import { globalIdToRawTileId, rawTileIdToGlobalId } from './rmvaTileCodec';
import { computeAutotileShape, applyShape, type RawTileProbe } from './autotileShape';

export interface TileGrid {
  readonly width: number;
  readonly height: number;
  /** Read the stored globalId at a cell (0 for empty). */
  get(x: number, y: number): number;
  /** Write a globalId at a cell. */
  set(x: number, y: number, globalId: number): void;
}

export interface PaintCell {
  x: number;
  y: number;
  /** The globalId to write (a kind-carrier for autotiles; shape is re-derived). */
  globalId: number;
}

export interface TileArea {
  width: number;
  height: number;
  ids: number[][];
}

function inBounds(grid: TileGrid, x: number, y: number): boolean {
  return x >= 0 && x < grid.width && y >= 0 && y < grid.height;
}

/** Raw RMVA tileId at a cell, or null when out of bounds (the OOB signal the shape engine expects). */
function rawAt(grid: TileGrid, x: number, y: number): number | null {
  if (!inBounds(grid, x, y)) return null;
  return globalIdToRmvaSafe(grid.get(x, y));
}

function globalIdToRmvaSafe(globalId: number): number {
  if (globalId <= 0) return 0;
  return globalIdToRawTileId(globalId);
}

/** Recompute one cell's autotile shape from its neighbours and rewrite it if changed. */
function reshapeCell(grid: TileGrid, x: number, y: number): void {
  const raw = globalIdToRmvaSafe(grid.get(x, y));
  if (!isAutotile(raw)) return;
  const probe: RawTileProbe = (dx, dy) => rawAt(grid, x + dx, y + dy);
  const shape = computeAutotileShape(raw, probe);
  const next = applyShape(raw, shape);
  if (next !== raw) grid.set(x, y, rawTileIdToGlobalId(next));
}

/** Pass 2: reshape every dirty cell and its 8 neighbours, deduplicated. */
function reshapeAround(grid: TileGrid, dirty: readonly PaintCell[]): void {
  const seen = new Set<number>();
  for (const cell of dirty) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cell.x + dx;
        const y = cell.y + dy;
        if (!inBounds(grid, x, y)) continue;
        const key = y * grid.width + x;
        if (seen.has(key)) continue;
        seen.add(key);
        reshapeCell(grid, x, y);
      }
    }
  }
}

/**
 * Stamp a batch of cells then reshape the affected region. The single entry point
 * for pen, rectangle, fill and erase — they differ only in which cells they pass.
 */
export function stampCells(grid: TileGrid, cells: readonly PaintCell[]): void {
  const written: PaintCell[] = [];
  for (const cell of cells) {
    if (!inBounds(grid, cell.x, cell.y)) continue;
    grid.set(cell.x, cell.y, cell.globalId);
    written.push(cell);
  }
  if (written.length === 0) return;
  reshapeAround(grid, written);
}

/**
 * Expand a selection (single tile or a rectangular multi-tile area) anchored at
 * (originX, originY) into the concrete cells to stamp. For autotiles the area ids
 * are kind-carriers; their shapes are fixed up by the reshape pass.
 */
export function selectionCells(
  originX: number,
  originY: number,
  selectedGlobalId: number,
  area: TileArea | null
): PaintCell[] {
  if (area && area.ids.length > 0) {
    const cells: PaintCell[] = [];
    for (let yy = 0; yy < area.height; yy++) {
      for (let xx = 0; xx < area.width; xx++) {
        cells.push({ x: originX + xx, y: originY + yy, globalId: area.ids[yy]?.[xx] ?? 0 });
      }
    }
    return cells;
  }
  return [{ x: originX, y: originY, globalId: selectedGlobalId }];
}

/** True when two raw tiles should be treated as the same fill target (kind for autotiles, exact otherwise). */
function sameFillTarget(rawA: number, rawB: number): boolean {
  if (isAutotile(rawA) && isAutotile(rawB)) return autotileKind(rawA) === autotileKind(rawB);
  return rawA === rawB;
}

/**
 * Flood-fill from (startX, startY): collect the contiguous region whose tiles
 * match the start cell (by autotile kind, or exact id for normal/empty). 4-way
 * connectivity, matching the native editor.
 */
export function floodFillRegion(grid: TileGrid, startX: number, startY: number): PaintCell[] {
  if (!inBounds(grid, startX, startY)) return [];
  const targetRaw = globalIdToRmvaSafe(grid.get(startX, startY));
  const region: PaintCell[] = [];
  const seen = new Set<number>();
  const queue: [number, number][] = [[startX, startY]];

  while (queue.length > 0) {
    const next = queue.shift();
    if (!next) continue;
    const [x, y] = next;
    if (!inBounds(grid, x, y)) continue;
    const key = y * grid.width + x;
    if (seen.has(key)) continue;
    seen.add(key);

    const raw = globalIdToRmvaSafe(grid.get(x, y));
    if (!sameFillTarget(targetRaw, raw)) continue;

    region.push({ x, y, globalId: 0 });
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  return region;
}

/** All cells inside an inclusive rectangle, each carrying the selection ids (area-tiled if multi-tile). */
export function rectangleCells(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  selectedGlobalId: number,
  area: TileArea | null
): PaintCell[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const cells: PaintCell[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (area && area.ids.length > 0) {
        const by = (y - minY) % area.height;
        const bx = (x - minX) % area.width;
        cells.push({ x, y, globalId: area.ids[by]?.[bx] ?? 0 });
      } else {
        cells.push({ x, y, globalId: selectedGlobalId });
      }
    }
  }
  return cells;
}
