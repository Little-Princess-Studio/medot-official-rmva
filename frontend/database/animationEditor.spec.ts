import { describe, expect, it } from 'vitest';
import {
  addCell,
  deleteFrame,
  duplicateFrame,
  emptyFrame,
  encodeCell,
  flashStateAt,
  insertFrame,
  decodeCell,
  removeCell,
  type RmvaFrame
} from './animationPlayer';

// A 2-cell frame in column-major Table layout: data[c + cellMax*p], cellMax=2.
// cell0 = [pattern 5, x 10, y 20, scale 50, rot 0, flip 1, op 255, blend 0]
// cell1 = [pattern 6, x -10, y 30, scale 150, rot 90, flip 0, op 128, blend 2]
const twoCellFrame = (): RmvaFrame => ({
  cellMax: 2,
  cellData: {
    xsize: 2,
    ysize: 8,
    zsize: 1,
    //    p0:   p1:    p2:    p3:     p4:    p5:   p6:     p7:
    data: [5, 6, 10, -10, 20, 30, 50, 150, 0, 90, 1, 0, 255, 128, 0, 2]
  }
});

const oneCellFrame = (): RmvaFrame => ({
  cellMax: 1,
  cellData: { xsize: 1, ysize: 8, zsize: 1, data: [0, 0, 0, 100, 0, 0, 255, 0] }
});

describe('encodeCell', () => {
  it('writes a partial cell change back column-major without touching other cells', () => {
    const next = encodeCell(twoCellFrame(), 1, { x: 99, scale: 200, flip: true });
    // cell1 updated; cell0 untouched.
    expect(decodeCell(next, 0)).toEqual({ pattern: 5, x: 10, y: 20, scale: 50, rotation: 0, flip: true, opacity: 255, blend: 0 });
    expect(decodeCell(next, 1)).toEqual({ pattern: 6, x: 99, y: 30, scale: 200, rotation: 90, flip: true, opacity: 128, blend: 2 });
    // raw layout still column-major, cellMax unchanged.
    expect(next.cellMax).toBe(2);
    expect(next.cellData.xsize).toBe(2);
  });

  it('is immutable (does not mutate the input frame)', () => {
    const original = twoCellFrame();
    const snapshot = JSON.stringify(original);
    encodeCell(original, 0, { pattern: 42 });
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('round-trips decode->encode (encoding a decoded cell yields identical data)', () => {
    const frame = twoCellFrame();
    const cell0 = decodeCell(frame, 0);
    expect(cell0).toBeDefined();
    if (!cell0) throw new Error('cell0');
    const next = encodeCell(frame, 0, cell0);
    expect(next.cellData.data).toEqual(frame.cellData.data);
  });

  it('writes flip false/true as 0/1 and pattern -1 (vacant)', () => {
    const next = encodeCell(oneCellFrame(), 0, { flip: true, pattern: -1 });
    expect(next.cellData.data[0]).toBe(-1); // pattern
    expect(next.cellData.data[5]).toBe(1); // flip stride: c + cellMax*5 = 0 + 1*5
  });
});

describe('addCell', () => {
  it('appends a default cell and re-strides data to the new cellMax', () => {
    const next = addCell(oneCellFrame());
    expect(next.cellMax).toBe(2);
    expect(next.cellData.xsize).toBe(2);
    // original cell0 preserved.
    expect(decodeCell(next, 0)).toEqual({ pattern: 0, x: 0, y: 0, scale: 100, rotation: 0, flip: false, opacity: 255, blend: 0 });
    // new cell1 = VX Ace default (pattern 0, centered, scale 100, opacity 255).
    expect(decodeCell(next, 1)).toEqual({ pattern: 0, x: 0, y: 0, scale: 100, rotation: 0, flip: false, opacity: 255, blend: 0 });
    // data length = cellMax * 8.
    expect(next.cellData.data).toHaveLength(16);
  });

  it('preserves both existing cells when adding a third', () => {
    const next = addCell(twoCellFrame());
    expect(next.cellMax).toBe(3);
    expect(decodeCell(next, 0)?.pattern).toBe(5);
    expect(decodeCell(next, 1)?.pattern).toBe(6);
    expect(decodeCell(next, 1)?.x).toBe(-10);
    expect(next.cellData.data).toHaveLength(24);
  });
});

describe('removeCell', () => {
  it('removes a cell and re-strides remaining cells down', () => {
    const frame = twoCellFrame();
    // removeCell is part of the public API; remove cell 0 -> only cell1 remains as the new cell0.
    const next = removeCell(frame, 0);
    expect(next.cellMax).toBe(1);
    expect(next.cellData.xsize).toBe(1);
    expect(decodeCell(next, 0)).toEqual({ pattern: 6, x: -10, y: 30, scale: 150, rotation: 90, flip: false, opacity: 128, blend: 2 });
    expect(next.cellData.data).toHaveLength(8);
  });

  it('removing the only cell yields an empty (cellMax 0) frame', () => {
    const next = removeCell(oneCellFrame(), 0);
    expect(next.cellMax).toBe(0);
    expect(next.cellData.data).toHaveLength(0);
  });
});

describe('emptyFrame', () => {
  it('creates a blank frame with cellMax 0', () => {
    const f = emptyFrame();
    expect(f.cellMax).toBe(0);
    expect(f.cellData.xsize).toBe(0);
    expect(f.cellData.ysize).toBe(8);
    expect(f.cellData.data).toEqual([]);
  });
});

describe('frame CRUD', () => {
  it('insertFrame inserts a blank frame at an index', () => {
    const frames = [oneCellFrame(), twoCellFrame()];
    const next = insertFrame(frames, 1);
    expect(next).toHaveLength(3);
    expect(next[1].cellMax).toBe(0); // blank
    expect(next[0].cellMax).toBe(1);
    expect(next[2].cellMax).toBe(2);
  });

  it('insertFrame clamps the index and appends past the end', () => {
    const frames = [oneCellFrame()];
    expect(insertFrame(frames, 99)).toHaveLength(2);
    expect(insertFrame(frames, -5)[0].cellMax).toBe(0);
  });

  it('duplicateFrame deep-copies a frame after it (edits to the copy do not affect the original)', () => {
    const frames = [twoCellFrame()];
    const next = duplicateFrame(frames, 0);
    expect(next).toHaveLength(2);
    expect(next[1].cellData.data).toEqual(next[0].cellData.data);
    // deep copy: mutating the copy's data array must not touch the source.
    next[1].cellData.data[0] = 999;
    expect(next[0].cellData.data[0]).toBe(5);
  });

  it('deleteFrame removes a frame by index', () => {
    const frames = [oneCellFrame(), twoCellFrame()];
    const next = deleteFrame(frames, 0);
    expect(next).toHaveLength(1);
    expect(next[0].cellMax).toBe(2);
  });

  it('frame CRUD never mutates the input array', () => {
    const frames = [oneCellFrame()];
    const snap = JSON.stringify(frames);
    insertFrame(frames, 0);
    duplicateFrame(frames, 0);
    deleteFrame(frames, 0);
    expect(JSON.stringify(frames)).toBe(snap);
  });
});

describe('flashStateAt', () => {
  const targetTiming = (frame: number, duration: number, alpha = 255) => ({
    frame,
    se: { name: '', volume: 80, pitch: 100 },
    flashScope: 1,
    flashColor: { red: 255, green: 200, blue: 100, alpha },
    flashDuration: duration
  });

  it('returns an inert state for non-array or empty timings', () => {
    expect(flashStateAt(null, 0)).toEqual({ hideTarget: false });
    expect(flashStateAt([], 3)).toEqual({ hideTarget: false });
  });

  it('activates a target flash at its frame at full alpha', () => {
    const state = flashStateAt([targetTiming(2, 5, 255)], 2);
    expect(state.target).toEqual({ red: 255, green: 200, blue: 100, alpha: 255 });
    expect(state.screen).toBeUndefined();
    expect(state.hideTarget).toBe(false);
  });

  it('fades the target flash linearly over flashDuration frames', () => {
    const timings = [targetTiming(0, 4, 200)];
    // elapsed 0 -> full; elapsed 2 -> half; elapsed 3 -> quarter; elapsed 4 -> inactive.
    expect(flashStateAt(timings, 0).target?.alpha).toBe(200);
    expect(flashStateAt(timings, 2).target?.alpha).toBe(100);
    expect(flashStateAt(timings, 3).target?.alpha).toBe(50);
    expect(flashStateAt(timings, 4).target).toBeUndefined();
  });

  it('is inactive before the timing frame and ignores non-positive durations', () => {
    expect(flashStateAt([targetTiming(3, 5)], 2).target).toBeUndefined();
    expect(flashStateAt([targetTiming(0, 0)], 0).target).toBeUndefined();
  });

  it('separates screen flash (scope 2) and hide target (scope 3)', () => {
    const screen = {
      frame: 1, se: { name: '', volume: 80, pitch: 100 },
      flashScope: 2, flashColor: { red: 0, green: 0, blue: 255, alpha: 255 }, flashDuration: 5
    };
    const hide = {
      frame: 1, se: { name: '', volume: 80, pitch: 100 },
      flashScope: 3, flashColor: { red: 0, green: 0, blue: 0, alpha: 0 }, flashDuration: 5
    };
    const state = flashStateAt([screen, hide], 2);
    expect(state.screen?.blue).toBe(255);
    expect(state.hideTarget).toBe(true);
    expect(state.target).toBeUndefined();
  });

  it('lets the most-recently-started timing of a scope win when two overlap', () => {
    const first = targetTiming(0, 10, 255); // would still be active at frame 4
    const second = targetTiming(4, 10, 100); // starts later -> wins at frame 4
    const state = flashStateAt([first, second], 4);
    expect(state.target?.alpha).toBe(100);
  });
});

