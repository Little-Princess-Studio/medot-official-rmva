import { describe, it, expect } from 'vitest';
import {
  stampCells,
  selectionCells,
  floodFillRegion,
  rectangleCells,
  type TileGrid,
  type PaintCell
} from './smartPaint';
import { rawTileIdToGlobalId, globalIdToRawTileId } from './rmvaTileCodec';
import { TILE_ID_A2, autotileKind, autotileShape, isAutotile } from './rmvaAutotile';

/** Simple dense-array TileGrid for tests. */
class ArrayGrid implements TileGrid {
  readonly width: number;
  readonly height: number;
  private cells: number[];
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cells = new Array(width * height).fill(0);
  }
  get(x: number, y: number): number {
    return this.cells[y * this.width + x] ?? 0;
  }
  set(x: number, y: number, globalId: number): void {
    this.cells[y * this.width + x] = globalId;
  }
}

const A2_KIND = autotileKind(TILE_ID_A2); // 16
/** globalId that carries A2 ground (kind 16), shape immaterial — engine re-derives it. */
const A2_GLOBAL = rawTileIdToGlobalId(TILE_ID_A2);

function shapeAt(grid: TileGrid, x: number, y: number): number {
  return autotileShape(globalIdToRawTileId(grid.get(x, y)));
}

describe('stampCells — single autotile placement re-derives shape', () => {
  it('isolated A2 stamp becomes shape 46 (standalone)', () => {
    const grid = new ArrayGrid(3, 3);
    stampCells(grid, [{ x: 1, y: 1, globalId: A2_GLOBAL }]);
    expect(isAutotile(globalIdToRawTileId(grid.get(1, 1)))).toBe(true);
    expect(autotileKind(globalIdToRawTileId(grid.get(1, 1)))).toBe(A2_KIND);
    expect(shapeAt(grid, 1, 1)).toBe(46);
  });

  it('center of a 3x3 same-kind block becomes interior shape 0, and neighbours reshape', () => {
    // 5x5 grid with the 3x3 block at (1,1)-(3,3) so the block's own corners have
    // in-bounds EMPTY neighbours (not the map edge, which would count as match).
    const grid = new ArrayGrid(5, 5);
    const cells: PaintCell[] = [];
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) cells.push({ x, y, globalId: A2_GLOBAL });
    stampCells(grid, cells);
    expect(shapeAt(grid, 2, 2)).toBe(0); // fully surrounded by same kind
    // The block's top-left corner has empty top/left neighbours -> convex, not interior.
    expect(shapeAt(grid, 1, 1)).not.toBe(0);
  });
});

describe('stampCells — pen stroke ordering (later cell reshapes earlier)', () => {
  it('painting an adjacent cell updates the previously-painted one', () => {
    const grid = new ArrayGrid(3, 1);
    // Stroke cell (0,0) alone first.
    stampCells(grid, [{ x: 0, y: 0, globalId: A2_GLOBAL }]);
    const isolatedShape = shapeAt(grid, 0, 0);
    // Now paint its right neighbour (1,0); (0,0) must reshape to "has right neighbour".
    stampCells(grid, [{ x: 1, y: 0, globalId: A2_GLOBAL }]);
    expect(shapeAt(grid, 0, 0)).not.toBe(isolatedShape);
    // Both are autotiles of the same kind.
    expect(autotileKind(globalIdToRawTileId(grid.get(0, 0)))).toBe(A2_KIND);
    expect(autotileKind(globalIdToRawTileId(grid.get(1, 0)))).toBe(A2_KIND);
  });
});

describe('erase reshapes surviving neighbours', () => {
  it('erasing a cell makes its former neighbours lose that connection', () => {
    const grid = new ArrayGrid(3, 1);
    stampCells(grid, [
      { x: 0, y: 0, globalId: A2_GLOBAL },
      { x: 1, y: 0, globalId: A2_GLOBAL },
      { x: 2, y: 0, globalId: A2_GLOBAL }
    ]);
    const middleConnected = shapeAt(grid, 1, 0);
    // Erase the right tile (globalId 0). Middle must reshape (lost right neighbour).
    stampCells(grid, [{ x: 2, y: 0, globalId: 0 }]);
    expect(grid.get(2, 0)).toBe(0);
    expect(shapeAt(grid, 1, 0)).not.toBe(middleConnected);
  });
});

describe('selectionCells', () => {
  it('single selection yields one cell', () => {
    expect(selectionCells(3, 4, A2_GLOBAL, null)).toEqual([{ x: 3, y: 4, globalId: A2_GLOBAL }]);
  });

  it('area selection expands to the area block', () => {
    const area = { width: 2, height: 2, ids: [[10, 11], [12, 13]] };
    const cells = selectionCells(5, 6, A2_GLOBAL, area);
    expect(cells).toEqual([
      { x: 5, y: 6, globalId: 10 },
      { x: 6, y: 6, globalId: 11 },
      { x: 5, y: 7, globalId: 12 },
      { x: 6, y: 7, globalId: 13 }
    ]);
  });
});

describe('floodFillRegion', () => {
  it('fills a contiguous same-kind region (4-way)', () => {
    const grid = new ArrayGrid(3, 3);
    // Left column kind A2, rest empty.
    for (let y = 0; y < 3; y++) grid.set(0, y, A2_GLOBAL);
    const region = floodFillRegion(grid, 0, 0);
    expect(region).toHaveLength(3);
    expect(region.every((c) => c.x === 0)).toBe(true);
  });

  it('matches empty target region too', () => {
    const grid = new ArrayGrid(2, 2); // all empty (0)
    const region = floodFillRegion(grid, 0, 0);
    expect(region).toHaveLength(4);
  });

  it('does not cross into a different kind', () => {
    const grid = new ArrayGrid(3, 1);
    grid.set(0, 0, A2_GLOBAL);
    grid.set(1, 0, rawTileIdToGlobalId(TILE_ID_A2 + 48)); // kind 17
    grid.set(2, 0, A2_GLOBAL);
    const region = floodFillRegion(grid, 0, 0);
    expect(region).toHaveLength(1);
    expect(region[0]).toMatchObject({ x: 0, y: 0 });
  });
});

describe('rectangleCells', () => {
  it('fills an inclusive rectangle with a single id', () => {
    const cells = rectangleCells(1, 1, 2, 2, A2_GLOBAL, null);
    expect(cells).toHaveLength(4);
    expect(cells.every((c) => c.globalId === A2_GLOBAL)).toBe(true);
  });

  it('tiles an area selection across the rectangle', () => {
    const area = { width: 2, height: 1, ids: [[100, 200]] };
    const cells = rectangleCells(0, 0, 3, 0, A2_GLOBAL, area);
    expect(cells.map((c) => c.globalId)).toEqual([100, 200, 100, 200]);
  });

  it('normalizes reversed drag coordinates', () => {
    const cells = rectangleCells(2, 2, 1, 1, A2_GLOBAL, null);
    expect(cells).toHaveLength(4);
    const xs = cells.map((c) => c.x).sort();
    expect(xs).toEqual([1, 1, 2, 2]);
  });
});

describe('integration: rectangle stamp produces connected autotiles', () => {
  it('a filled rectangle has an interior cell at shape 0', () => {
    // 5x5 grid, rectangle at (1,1)-(3,3); interior cell (2,2) is fully surrounded,
    // while an edge cell of the rectangle borders in-bounds empties.
    const grid = new ArrayGrid(5, 5);
    const cells = rectangleCells(1, 1, 3, 3, A2_GLOBAL, null);
    stampCells(grid, cells);
    expect(shapeAt(grid, 2, 2)).toBe(0);
    // Top-middle edge cell of the rectangle has an empty cell above it.
    expect(shapeAt(grid, 2, 1)).not.toBe(0);
  });

  it('normal tiles inside a rectangle are written verbatim (no reshape)', () => {
    const grid = new ArrayGrid(3, 3);
    const normalGlobal = rawTileIdToGlobalId(770); // a B-sheet normal tile
    stampCells(grid, rectangleCells(0, 0, 2, 2, normalGlobal, null));
    expect(grid.get(1, 1)).toBe(normalGlobal); // unchanged by reshape
    expect(isAutotile(globalIdToRawTileId(grid.get(1, 1)))).toBe(false);
  });
});
