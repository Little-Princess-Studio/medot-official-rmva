import { describe, expect, it } from 'vitest';
import {
  cellSourceRect,
  decodeCell,
  frameCellCount,
  normalizeFrames,
  interpolateFrames,
  transformFrames,
  subtractPixels,
  type RmvaCell
} from './animationPlayer';

// Real-shape frame from a dumped VX Ace animation ("格斗/物理", Attack1):
// cellData is a Table(xsize=cellMax, ysize=8, zsize=1); the flat data array is
// column-major: data[cell + cellMax * param]. For 1 cell:
//   [pattern=1, x=0, y=24, scale=100, rotation=0, flip=0, opacity=255, blend=1]
const oneCellFrame = {
  cellMax: 1,
  cellData: { xsize: 1, ysize: 8, zsize: 1, data: [1, 0, 24, 100, 0, 0, 255, 1] }
};

// A 2-cell frame: data laid out column-major so param p of cell c = data[c + 2*p].
// cell0 = [pattern0, x0, y0, ...], cell1 = [pattern1, x1, y1, ...].
const twoCellFrame = {
  cellMax: 2,
  cellData: {
    xsize: 2,
    ysize: 8,
    zsize: 1,
    // p0:    p1:   p2:   p3(scale): p4(rot): p5(flip): p6(op): p7(blend)
    data: [5, 6, 10, -10, 20, 30, 50, 150, 0, 90, 1, 0, 255, 128, 0, 2]
  }
};

describe('decodeCell', () => {
  it('subtracts source color at its opacity without altering destination alpha', () => {
    const pixels = new Uint8ClampedArray([200,100,40,255,50,60,70,128]);
    subtractPixels(pixels, new Uint8ClampedArray([100,100,100,128,255,255,255,0]));
    expect([...pixels]).toEqual([150,50,0,255,50,60,70,128]);
  });
  it('interpolates intermediate cells and transforms a chosen range without changing endpoints', () => {
    const finish = { cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [1, 100, 124, 200, 90, 0, 55, 1] } };
    const input = [oneCellFrame, oneCellFrame, finish];
    const next = interpolateFrames(input, 0, 2);
    expect(decodeCell(next[1], 0)).toMatchObject({ x: 50, y: 74, scale: 150, rotation: 45, opacity: 155 });
    expect(next[0]).toEqual(oneCellFrame); expect(next[2]).toEqual(finish);
    expect(input[1]).toEqual(oneCellFrame);
    const moved = transformFrames(next, 1, 1, 10, -20, 50);
    expect(decodeCell(moved[1], 0)).toMatchObject({ x: 60, y: 54, scale: 75 });
    expect(moved[0]).toEqual(next[0]);
  });
  it('decodes the 8 params of a single-cell frame from column-major Table data', () => {
    const cell = decodeCell(oneCellFrame, 0);
    expect(cell).toEqual<RmvaCell>({
      pattern: 1,
      x: 0,
      y: 24,
      scale: 100,
      rotation: 0,
      flip: false,
      opacity: 255,
      blend: 1
    });
  });

  it('decodes both cells of a two-cell frame using data[cell + cellMax*param]', () => {
    expect(decodeCell(twoCellFrame, 0)).toEqual<RmvaCell>({
      pattern: 5,
      x: 10,
      y: 20,
      scale: 50,
      rotation: 0,
      flip: true,
      opacity: 255,
      blend: 0
    });
    expect(decodeCell(twoCellFrame, 1)).toEqual<RmvaCell>({
      pattern: 6,
      x: -10,
      y: 30,
      scale: 150,
      rotation: 90,
      flip: false,
      opacity: 128,
      blend: 2
    });
  });

  it('returns undefined for a vacant cell (pattern -1)', () => {
    const frame = { cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [-1, 0, 0, 100, 0, 0, 255, 0] } };
    expect(decodeCell(frame, 0)).toBeUndefined();
  });

  it('returns undefined for an out-of-range cell index', () => {
    expect(decodeCell(oneCellFrame, 5)).toBeUndefined();
  });

  it('tolerates malformed/short data without throwing', () => {
    const broken = { cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [2] } };
    const cell = decodeCell(broken, 0);
    // pattern present, the rest default sensibly.
    expect(cell?.pattern).toBe(2);
    expect(cell?.scale).toBe(100);
    expect(cell?.opacity).toBe(255);
  });
});

describe('cellSourceRect', () => {
  it('maps a pattern index to a 192x192 source rect using the sheet column count', () => {
    // A 960x576 sheet -> 5 cols x 3 rows of 192px cells.
    const cols = Math.floor(960 / 192); // 5
    expect(cellSourceRect(0, cols)).toEqual({ sx: 0, sy: 0, size: 192 });
    expect(cellSourceRect(4, cols)).toEqual({ sx: 4 * 192, sy: 0, size: 192 });
    expect(cellSourceRect(5, cols)).toEqual({ sx: 0, sy: 192, size: 192 });
    expect(cellSourceRect(7, cols)).toEqual({ sx: 2 * 192, sy: 192, size: 192 });
  });

  it('handles a narrow 3-col sheet (576x192)', () => {
    const cols = Math.floor(576 / 192); // 3
    expect(cellSourceRect(1, cols)).toEqual({ sx: 192, sy: 0, size: 192 });
    expect(cellSourceRect(3, cols)).toEqual({ sx: 0, sy: 192, size: 192 });
  });
});

describe('frameCellCount + normalizeFrames', () => {
  it('counts cells in a frame', () => {
    expect(frameCellCount(oneCellFrame)).toBe(1);
    expect(frameCellCount(twoCellFrame)).toBe(2);
  });

  it('normalizes an unknown value into a typed frame array', () => {
    expect(normalizeFrames(null)).toEqual([]);
    expect(normalizeFrames('nope')).toEqual([]);
    const frames = normalizeFrames([oneCellFrame, twoCellFrame]);
    expect(frames).toHaveLength(2);
    expect(frames[0].cellMax).toBe(1);
  });

  it('drops frames whose cellData is malformed', () => {
    const frames = normalizeFrames([oneCellFrame, { cellMax: 1 }, { nope: true }]);
    expect(frames).toHaveLength(1);
  });
});
