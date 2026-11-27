export interface RmvaPixelFrame {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export const RMVA_TILESET_SHEET_SIZE = 512;
export const RMVA_A5_SHEET_WIDTH = 256;
export const RMVA_A5_SHEET_HEIGHT = 512;
export const RMVA_A5_COLS = 8;
export const RMVA_A5_ROWS = 16;
export const RMVA_TILE_SIZE = 32;
export const RMVA_SHEET_COLS = 16;
export const RMVA_SHEET_ROWS = 16;
export const RMVA_HALF_COLS = 8;
export const RMVA_SHEET_BASE_IDS = {
  A5: 1536,
  B: 0,
  C: 256,
  D: 512,
  E: 768
} as const;

export const RMVA_FLAG_PASSABLE = 0;
export const RMVA_FLAG_IMPASSABLE = 15;
export const RMVA_FLAG_STAR_SKIP = 16;

export type RmvaNormalSheetSlot = keyof typeof RMVA_SHEET_BASE_IDS;

export interface RmvaTileMapping {
  readonly col: number;
  readonly row: number;
  readonly localIndex: number;
  readonly rawTileId: number;
  readonly opaquePixels: number;
  readonly blocked: boolean;
}

export interface RmvaTilesetSheetResult {
  readonly sheet: RmvaPixelFrame;
  readonly slot: RmvaNormalSheetSlot;
  readonly tiles: readonly RmvaTileMapping[];
  readonly flagPatches: Readonly<Record<number, number>>;
}

export function rmvaNormalSheetLocalIndex(col: number, row: number): number {
  if (col < 0 || col >= RMVA_SHEET_COLS || row < 0 || row >= RMVA_SHEET_ROWS) {
    throw new RangeError(`Sheet cell (${col}, ${row}) is outside 16x16`);
  }
  return col < RMVA_HALF_COLS
    ? row * RMVA_HALF_COLS + col
    : 128 + row * RMVA_HALF_COLS + (col - RMVA_HALF_COLS);
}

export function buildRmvaNormalTilesetSheet(
  source: RmvaPixelFrame,
  options: {
    readonly slot: RmvaNormalSheetSlot;
    readonly defaultBlocked: boolean;
    readonly alphaCoverageThreshold?: number;
  }
): RmvaTilesetSheetResult {
  const threshold = options.alphaCoverageThreshold ?? 0.2;
  const baseId = RMVA_SHEET_BASE_IDS[options.slot];
  const isA5 = options.slot === 'A5';
  const outW = isA5 ? RMVA_A5_SHEET_WIDTH : RMVA_TILESET_SHEET_SIZE;
  const outH = isA5 ? RMVA_A5_SHEET_HEIGHT : RMVA_TILESET_SHEET_SIZE;
  const sheetCols = isA5 ? RMVA_A5_COLS : RMVA_SHEET_COLS;
  const sheetRows = isA5 ? RMVA_A5_ROWS : RMVA_SHEET_ROWS;
  const outData = new Uint8ClampedArray(outW * outH * 4);
  const copyW = Math.min(source.width, outW);
  const copyH = Math.min(source.height, outH);

  for (let y = 0; y < copyH; y++) {
    const srcStart = y * source.width * 4;
    const dstStart = y * outW * 4;
    outData.set(source.data.subarray(srcStart, srcStart + copyW * 4), dstStart);
  }

  const tiles: RmvaTileMapping[] = [];
  const flagPatches: Record<number, number> = {};
  const minOpaque = Math.round(RMVA_TILE_SIZE * RMVA_TILE_SIZE * threshold);

  for (let row = 0; row < sheetRows; row++) {
    for (let col = 0; col < sheetCols; col++) {
      let opaquePixels = 0;
      for (let dy = 0; dy < RMVA_TILE_SIZE; dy++) {
        const y = row * RMVA_TILE_SIZE + dy;
        for (let dx = 0; dx < RMVA_TILE_SIZE; dx++) {
          const x = col * RMVA_TILE_SIZE + dx;
          const alpha = outData[(y * outW + x) * 4 + 3] ?? 0;
          if (alpha >= 128) opaquePixels += 1;
        }
      }
      const localIndex = isA5 ? (row * sheetCols + col) : rmvaNormalSheetLocalIndex(col, row);
      const rawTileId = baseId + localIndex;
      const hasContent = opaquePixels >= minOpaque;
      const blocked = options.defaultBlocked && hasContent;
      tiles.push({ col, row, localIndex, rawTileId, opaquePixels, blocked });
      if (rawTileId === 0) {
        // RMVA reserves tile ID 0 (Sheet B top-left) as empty/transparent across all layers;
        // it must keep flag 0x10 (star/skip) so empty upper layers do not short-circuit passage checks.
        flagPatches[rawTileId] = RMVA_FLAG_STAR_SKIP;
      } else {
        flagPatches[rawTileId] = hasContent
          ? (blocked ? RMVA_FLAG_IMPASSABLE : RMVA_FLAG_PASSABLE)
          : RMVA_FLAG_STAR_SKIP;
      }
    }
  }

  return {
    sheet: { width: outW, height: outH, data: outData },
    slot: options.slot,
    tiles,
    flagPatches
  };
}
