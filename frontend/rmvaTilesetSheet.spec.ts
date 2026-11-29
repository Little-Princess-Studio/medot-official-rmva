import { describe, expect, it } from 'vitest';
import {
  buildRmvaNormalTilesetSheet,
  RMVA_FLAG_IMPASSABLE,
  RMVA_FLAG_PASSABLE,
  RMVA_FLAG_STAR_SKIP,
  rmvaNormalSheetLocalIndex
} from './rmvaTilesetSheet';

describe('rmvaTilesetSheet', () => {
  it('maps left and right halves of a 16x16 RMVA B-E sheet to local indices 0..255', () => {
    expect(rmvaNormalSheetLocalIndex(0, 0)).toBe(0);
    expect(rmvaNormalSheetLocalIndex(7, 0)).toBe(7);
    expect(rmvaNormalSheetLocalIndex(0, 1)).toBe(8);
    expect(rmvaNormalSheetLocalIndex(7, 15)).toBe(127);
    expect(rmvaNormalSheetLocalIndex(8, 0)).toBe(128);
    expect(rmvaNormalSheetLocalIndex(15, 0)).toBe(135);
    expect(rmvaNormalSheetLocalIndex(15, 15)).toBe(255);
  });

  it('builds a 512x512 sheet and computes walkable/blocked/skip passability flags', () => {
    const data = new Uint8ClampedArray(64 * 32 * 4);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 64 + x) * 4;
        data[i] = 120;
        data[i + 1] = 80;
        data[i + 2] = 40;
        data[i + 3] = 255;
      }
    }
    const blockedRes = buildRmvaNormalTilesetSheet(
      { width: 64, height: 32, data },
      { slot: 'D', defaultBlocked: true }
    );
    expect(blockedRes.sheet.width).toBe(512);
    expect(blockedRes.sheet.height).toBe(512);
    expect(blockedRes.flagPatches[512]).toBe(RMVA_FLAG_IMPASSABLE);
    expect(blockedRes.flagPatches[513]).toBe(RMVA_FLAG_STAR_SKIP);

    const walkableRes = buildRmvaNormalTilesetSheet(
      { width: 64, height: 32, data },
      { slot: 'C', defaultBlocked: false }
    );
    expect(walkableRes.flagPatches[256]).toBe(RMVA_FLAG_PASSABLE);

    const sheetBRes = buildRmvaNormalTilesetSheet(
      { width: 64, height: 32, data },
      { slot: 'B', defaultBlocked: false }
    );
    expect(sheetBRes.flagPatches[0]).toBe(RMVA_FLAG_STAR_SKIP);
  });
});
