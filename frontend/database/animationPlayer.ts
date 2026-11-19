/**
 * Pure (no-Vue, no-DOM) core for the RMVA animation player.
 *
 * RPG Maker VX Ace animation data, after import, is:
 *   frames: Array<{ cellMax: number, cellData: { xsize, ysize, zsize, data:number[] } }>
 * `cellData` is a flattened RGSS3 `Table(xsize = cellMax, ysize = 8, zsize = 1)`.
 * RGSS Table indexing is `data[x + xsize*(y + ysize*z)]`, so for cell `c` and
 * parameter `p` (z = 0): `data[c + cellMax*p]`. The 8 parameters per cell are:
 *   0 pattern (-1 = vacant; else 0-based index into the sprite sheet)
 *   1 x offset (px, relative to the animation center)
 *   2 y offset (px)
 *   3 scale (percent; 100 = original)
 *   4 rotation (degrees)
 *   5 flip (0 = normal, 1 = horizontal mirror)
 *   6 opacity (0-255)
 *   7 blend mode (0 = normal, 1 = add, 2 = subtract)
 *
 * The sprite sheet is a grid of CELL_SIZE (192px) cells; the column count is
 * derived from the loaded image width at render time (sheets are variable size).
 */

export const CELL_SIZE = 192;
export const CELL_PARAMS = 8;

/** RGSS subtract blend preserves destination alpha and subtracts premultiplied source RGB. */
export function subtractPixels(destination: Uint8ClampedArray, source: Uint8ClampedArray): void {
  for (let index = 0; index < destination.length; index += 4) {
    const alpha = source[index + 3] / 255;
    for (let channel = 0; channel < 3; channel++) destination[index + channel] = Math.max(0, Math.round(destination[index + channel] - source[index + channel] * alpha));
  }
}

export interface RmvaCellData {
  xsize: number;
  ysize: number;
  zsize: number;
  data: number[];
}

export interface RmvaFrame {
  __animationOrigin?: unknown;
  cellMax: number;
  cellData: RmvaCellData;
}

export interface RmvaCell {
  pattern: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flip: boolean;
  opacity: number;
  blend: number;
}

export interface CellSourceRect {
  sx: number;
  sy: number;
  size: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCellData(value: unknown): value is RmvaCellData {
  return (
    isRecord(value) &&
    typeof value.xsize === 'number' &&
    typeof value.ysize === 'number' &&
    typeof value.zsize === 'number' &&
    Array.isArray(value.data)
  );
}

function isFrame(value: unknown): value is RmvaFrame {
  return isRecord(value) && typeof value.cellMax === 'number' && isCellData(value.cellData);
}

/** Read parameter `param` (0-7) of cell `cellIndex` from the column-major Table. */
function cellParam(frame: RmvaFrame, cellIndex: number, param: number, fallback: number): number {
  // Use the stored xsize as the stride (it equals cellMax in real data); fall
  // back to cellMax if xsize is 0/missing so a single-cell row still decodes.
  const stride = frame.cellData.xsize > 0 ? frame.cellData.xsize : Math.max(1, frame.cellMax);
  const value = frame.cellData.data[cellIndex + stride * param];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Decode one cell of a frame into a typed {@link RmvaCell}. Returns `undefined`
 * for a vacant cell (pattern -1) or an out-of-range / malformed cell.
 */
export function decodeCell(frame: unknown, cellIndex: number): RmvaCell | undefined {
  if (!isFrame(frame)) return undefined;
  if (cellIndex < 0 || cellIndex >= frame.cellMax) return undefined;

  const pattern = cellParam(frame, cellIndex, 0, -1);
  if (pattern < 0) return undefined; // vacant cell

  return {
    pattern,
    x: cellParam(frame, cellIndex, 1, 0),
    y: cellParam(frame, cellIndex, 2, 0),
    scale: cellParam(frame, cellIndex, 3, 100),
    rotation: cellParam(frame, cellIndex, 4, 0),
    flip: cellParam(frame, cellIndex, 5, 0) !== 0,
    opacity: cellParam(frame, cellIndex, 6, 255),
    blend: cellParam(frame, cellIndex, 7, 0)
  };
}

/**
 * Source rect (within the sprite sheet) for a pattern index, given the sheet's
 * column count. Each cell is {@link CELL_SIZE}px square.
 */
export function cellSourceRect(pattern: number, sheetColumns: number): CellSourceRect {
  const cols = Math.max(1, sheetColumns);
  const col = pattern % cols;
  const row = Math.floor(pattern / cols);
  return { sx: col * CELL_SIZE, sy: row * CELL_SIZE, size: CELL_SIZE };
}

/** Number of cells in a frame. */
export function frameCellCount(frame: unknown): number {
  return isFrame(frame) ? frame.cellMax : 0;
}

/** Coerce an unknown imported value into a clean typed frame array. */
export function normalizeFrames(value: unknown): RmvaFrame[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isFrame);
}

/** Sheet column count for a loaded image width (variable-size sheets). */
export function sheetColumns(imageWidth: number): number {
  return Math.max(1, Math.floor(imageWidth / CELL_SIZE));
}

// ---------------------------------------------------------------------------
// Editing (pure, immutable). Every mutation rebuilds the column-major Table so
// `data` always has exactly cellMax*8 entries laid out as data[c + cellMax*p].
// ---------------------------------------------------------------------------

/** Default cell for a newly added cell (VX Ace: first sprite, centered, opaque). */
export function defaultCell(): RmvaCell {
  return { pattern: 0, x: 0, y: 0, scale: 100, rotation: 0, flip: false, opacity: 255, blend: 0 };
}

/** Decode every cell of a frame into a dense RmvaCell[] (vacant cells become defaults). */
function decodeAllCells(frame: RmvaFrame): RmvaCell[] {
  const cells: RmvaCell[] = [];
  for (let c = 0; c < frame.cellMax; c += 1) {
    const cell = decodeCell(frame, c);
    // A vacant (pattern -1) cell still occupies a slot; preserve it as pattern -1.
    cells.push(cell ?? { ...defaultCell(), pattern: cellParam(frame, c, 0, -1) });
  }
  return cells;
}

/** Build a frame from a list of cells, producing a fresh column-major Table. */
function buildFrame(cells: RmvaCell[]): RmvaFrame {
  const cellMax = cells.length;
  const data = new Array<number>(cellMax * CELL_PARAMS).fill(0);
  cells.forEach((cell, c) => {
    data[c + cellMax * 0] = cell.pattern;
    data[c + cellMax * 1] = cell.x;
    data[c + cellMax * 2] = cell.y;
    data[c + cellMax * 3] = cell.scale;
    data[c + cellMax * 4] = cell.rotation;
    data[c + cellMax * 5] = cell.flip ? 1 : 0;
    data[c + cellMax * 6] = cell.opacity;
    data[c + cellMax * 7] = cell.blend;
  });
  return { cellMax, cellData: { xsize: cellMax, ysize: CELL_PARAMS, zsize: 1, data } };
}

/** Immutably write a partial cell change back (column-major preserved). */
export function encodeCell(frame: RmvaFrame, cellIndex: number, partial: Partial<RmvaCell>): RmvaFrame {
  const cells = decodeAllCells(frame);
  const current = cells[cellIndex];
  if (current === undefined) return { ...frame, ...buildFrame(cells) };
  cells[cellIndex] = { ...current, ...partial };
  return { ...frame, ...buildFrame(cells) };
}

/** Append a default cell, re-striding the Table to the new cellMax. */
export function addCell(frame: RmvaFrame): RmvaFrame {
  const cells = decodeAllCells(frame);
  cells.push(defaultCell());
  return { ...frame, ...buildFrame(cells) };
}

/** Remove a cell, re-striding remaining cells down (empty frame if last). */
export function removeCell(frame: RmvaFrame, cellIndex: number): RmvaFrame {
  const cells = decodeAllCells(frame);
  if (cellIndex < 0 || cellIndex >= cells.length) return { ...frame, ...buildFrame(cells) };
  cells.splice(cellIndex, 1);
  return { ...frame, ...buildFrame(cells) };
}

/** A blank frame (no cells). */
export function emptyFrame(): RmvaFrame {
  return { cellMax: 0, cellData: { xsize: 0, ysize: CELL_PARAMS, zsize: 1, data: [] } };
}

function cloneFrame(frame: RmvaFrame): RmvaFrame {
  return {
    ...frame,
    cellMax: frame.cellMax,
    cellData: {
      xsize: frame.cellData.xsize,
      ysize: frame.cellData.ysize,
      zsize: frame.cellData.zsize,
      data: [...frame.cellData.data]
    }
  };
}

/** Insert a blank frame at `index` (clamped); returns a new array. */
export function insertFrame(frames: RmvaFrame[], index: number): RmvaFrame[] {
  const next = frames.map(cloneFrame);
  const at = Math.max(0, Math.min(next.length, index));
  next.splice(at, 0, emptyFrame());
  return next;
}

/** Deep-duplicate the frame at `index`, inserting the copy right after it. */
export function duplicateFrame(frames: RmvaFrame[], index: number): RmvaFrame[] {
  const next = frames.map(cloneFrame);
  if (index < 0 || index >= next.length) return next;
  next.splice(index + 1, 0, cloneFrame(next[index]));
  return next;
}

/** Delete the frame at `index`; returns a new array. */
export function interpolateFrames(frames: RmvaFrame[], start: number, end: number): RmvaFrame[] {
  const next = frames.map(cloneFrame);
  if (start < 0 || end >= next.length || end <= start + 1) return next;
  const first = decodeAllCells(next[start]);
  const last = decodeAllCells(next[end]);
  for (let index = start + 1; index < end; index++) {
    const ratio = (index - start) / (end - start);
    const cells = first.map((cell, slot) => {
      const target = last[slot];
      if (!target || cell.pattern < 0 || target.pattern < 0) return { ...cell };
      const lerp = (a: number, b: number): number => Math.round(a + (b - a) * ratio);
      return { ...cell, x: lerp(cell.x, target.x), y: lerp(cell.y, target.y), scale: lerp(cell.scale, target.scale), rotation: lerp(cell.rotation, target.rotation), opacity: lerp(cell.opacity, target.opacity) };
    });
    next[index] = { ...next[index], ...buildFrame(cells) };
  }
  return next;
}
export function transformFrames(frames: RmvaFrame[], start: number, end: number, offsetX: number, offsetY: number, scale: number): RmvaFrame[] {
  return frames.map((frame, index) => index < start || index > end ? cloneFrame(frame) : { ...frame, ...buildFrame(decodeAllCells(frame).map(cell => ({ ...cell, x: cell.x + offsetX, y: cell.y + offsetY, scale: Math.round(cell.scale * scale / 100) }))) });
}
export function deleteFrame(frames: RmvaFrame[], index: number): RmvaFrame[] {
  const next = frames.map(cloneFrame);
  if (index < 0 || index >= next.length) return next;
  next.splice(index, 1);
  return next;
}

// ---------------------------------------------------------------------------
// Timing flash effects (pure). VX Ace animations carry a list of "timings"; when
// playback reaches a timing's frame, a flash starts and fades linearly over
// `flashDuration` frames. flashScope: 0 none, 1 flash target, 2 flash screen,
// 3 hide target. flashColor is {red,green,blue,alpha} each 0-255. This mirrors
// the engine's preview so the editor shows the same effect on the target sprite.
// ---------------------------------------------------------------------------

export interface RmvaFlashColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

export interface RmvaTimingLike {
  frame: number;
  flashScope: number;
  flashColor: RmvaFlashColor;
  flashDuration: number;
}

export interface FlashState {
  /** Faded color tinting the target sprite (scope 1), if any is active. */
  target?: RmvaFlashColor;
  /** Faded color flashing the whole screen (scope 2), if any is active. */
  screen?: RmvaFlashColor;
  /** Whether the target sprite is hidden this frame (scope 3). */
  hideTarget: boolean;
}

function isFlashColor(value: unknown): value is RmvaFlashColor {
  return (
    isRecord(value) &&
    typeof value.red === 'number' &&
    typeof value.green === 'number' &&
    typeof value.blue === 'number' &&
    typeof value.alpha === 'number'
  );
}

function isTimingLike(value: unknown): value is RmvaTimingLike {
  return (
    isRecord(value) &&
    typeof value.frame === 'number' &&
    typeof value.flashScope === 'number' &&
    typeof value.flashDuration === 'number' &&
    isFlashColor(value.flashColor)
  );
}

/** Linearly fade a flash color's alpha by elapsed/duration (full at 0, gone at duration). */
function fadedColor(color: RmvaFlashColor, elapsed: number, duration: number): RmvaFlashColor {
  const factor = duration <= 0 ? 0 : Math.max(0, (duration - elapsed) / duration);
  return {
    red: color.red,
    green: color.green,
    blue: color.blue,
    alpha: Math.round(color.alpha * factor)
  };
}

/**
 * Resolve the flash effects active at `currentFrame` from a timing list. For
 * each scope the most-recently-started timing (largest frame <= currentFrame and
 * still within its duration) wins. Timings with flashDuration <= 0 are ignored.
 * scope 1 -> target tint, scope 2 -> screen flash, scope 3 -> hide target.
 */
export function flashStateAt(timings: unknown, currentFrame: number): FlashState {
  const state: FlashState = { hideTarget: false };
  if (!Array.isArray(timings)) return state;

  let targetStart = -1;
  let screenStart = -1;
  let hideStart = -1;

  for (const raw of timings) {
    if (!isTimingLike(raw)) continue;
    if (raw.flashDuration <= 0) continue;
    const elapsed = currentFrame - raw.frame;
    if (elapsed < 0 || elapsed >= raw.flashDuration) continue;

    if (raw.flashScope === 1 && raw.frame > targetStart) {
      targetStart = raw.frame;
      state.target = fadedColor(raw.flashColor, elapsed, raw.flashDuration);
    } else if (raw.flashScope === 2 && raw.frame > screenStart) {
      screenStart = raw.frame;
      state.screen = fadedColor(raw.flashColor, elapsed, raw.flashDuration);
    } else if (raw.flashScope === 3 && raw.frame > hideStart) {
      hideStart = raw.frame;
      state.hideTarget = true;
    }
  }

  return state;
}
