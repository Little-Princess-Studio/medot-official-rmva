<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { i18n } from '../../../../i18n';
import { ROW_CONTEXT_KEY } from '../../../../schema/rowContext';
import type { FieldSchema } from '../../../../schema/types';
import { readAssetDirectory } from '../../../../services/fsSystem';
import { useProjectStore } from '../../../../store/useProjectStore';
import { resolveGraphicUrl, listGraphicNames } from '../../graphicResolver';
import {
  CELL_SIZE,
  addCell,
  cellSourceRect,
  decodeCell,
  deleteFrame,
  duplicateFrame,
  encodeCell,
  flashStateAt,
  insertFrame,
  normalizeFrames,
  removeCell,
  sheetColumns,
  type FlashState,
  type RmvaCell,
  type RmvaFrame
} from '../../database/animationPlayer';

/**
 * Player for an RMVA animation. Mounted on the `frames` field, it injects the
 * sibling row fields (animation1Name/animation1Hue/animation2Name/animation2Hue)
 * via the row context, loads both sprite sheets, and composites every cell of
 * the current frame onto a canvas (offset, scale, rotation, flip, opacity,
 * blend, hue). A rAF loop plays the sequence; a clickable timeline scrubs frames.
 * Defaults to a read-only player, with an opt-in edit mode for frame/cell/timing
 * changes. All frame writes go through commitFrames so row-context updates cannot
 * be clobbered by simultaneous modelValue emits.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const rowContext = inject(ROW_CONTEXT_KEY, undefined);

// Visual render area. The canvas fills its parent stage div, so its pixel size is
// measured from the stage (via ResizeObserver) rather than fixed. The VX Ace
// animation is a 192px-square coordinate space centred in the canvas; cells are
// scaled by `scale` = (shorter canvas side) / 192 so the animation always fits.
// Defaults to a 288px square so headless/jsdom mounts (no layout) still render and
// the unit tests' centre-based hit-tests stay valid.
const DEFAULT_VIEW = 288; // 192 * 1.5
const MIN_VIEW = 192;
const viewW = ref(DEFAULT_VIEW);
const viewH = ref(DEFAULT_VIEW);
const scale = computed<number>(() => Math.min(viewW.value, viewH.value) / CELL_SIZE);
const FRAME_MS = 1000 / 15; // VX Ace animations play at ~15 fps

const stage = ref<HTMLElement | null>(null);
let resizeObserver: ResizeObserver | undefined;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);

const frames = computed<RmvaFrame[]>(() => normalizeFrames(props.modelValue));
const frameCount = computed<number>(() => frames.value.length);

const readRow = (key: string): unknown => rowContext?.row.value[key];
const animation1Name = computed<string>(() => (typeof readRow('animation1Name') === 'string' ? readRow('animation1Name') as string : ''));
const animation2Name = computed<string>(() => (typeof readRow('animation2Name') === 'string' ? readRow('animation2Name') as string : ''));
const animation1Hue = computed<number>(() => (typeof readRow('animation1Hue') === 'number' ? readRow('animation1Hue') as number : 0));
const animation2Hue = computed<number>(() => (typeof readRow('animation2Hue') === 'number' ? readRow('animation2Hue') as number : 0));

const canvas = ref<HTMLCanvasElement | null>(null);
const sheet1 = ref<HTMLImageElement | null>(null);
const sheet2 = ref<HTMLImageElement | null>(null);
const currentFrame = ref(0);
const isPlaying = ref(false);
const editMode = ref(false);
const noGraphic = ref(false);
const selectedCellIndex = ref<number | undefined>(undefined);
const dragDraftCell = ref<RmvaCell | undefined>(undefined);
const timings = ref<RmvaTiming[]>([]);
const seNames = ref<string[]>([]);
// Target battler is a LOCAL preview aid (which monster the animation plays over),
// mirroring RMVA's editor. It is editor-only state: never written to the row or
// modelValue, so it cannot affect the animation's round-trip data. It is drawn
// ON the canvas (behind the cells) so timing flash effects can tint it.
const targetName = ref<string>('');
const targetImage = ref<HTMLImageElement | null>(null);
const battlerNames = ref<string[]>([]);

let rafId = 0;
let lastTick = 0;
let loadGeneration = 0;

interface DragState {
  pointerId: number;
  startPx: number;
  startPy: number;
  startCell: RmvaCell;
}

interface RmvaTiming {
  frame: number;
  se: {
    name: string;
    volume: number;
    pitch: number;
  };
  flashScope: number;
  flashColor: {
    red: number;
    green: number;
    blue: number;
    alpha: number;
  };
  flashDuration: number;
}

type CellNumberParam = 'pattern' | 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'blend';
type TimingNumberField = 'frame' | 'flashScope' | 'flashDuration';
type TimingSeNumberField = 'volume' | 'pitch';
type TimingColorField = 'red' | 'green' | 'blue' | 'alpha';

let dragState: DragState | undefined;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const numberFromUnknown = (value: unknown, fallback: number): number => (
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
);

const stringFromUnknown = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);

const parseNumberInput = (event: Event): number | undefined => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement)) return undefined;
  const value = Number(target.value);
  return Number.isFinite(value) ? value : undefined;
};

const normalizeTiming = (value: unknown): RmvaTiming => {
  const record = isRecord(value) ? value : {};
  const se = isRecord(record.se) ? record.se : {};
  const flashColor = isRecord(record.flashColor) ? record.flashColor : {};

  return {
    frame: numberFromUnknown(record.frame, 0),
    se: {
      name: stringFromUnknown(se.name),
      volume: numberFromUnknown(se.volume, 80),
      pitch: numberFromUnknown(se.pitch, 100)
    },
    flashScope: numberFromUnknown(record.flashScope, 0),
    flashColor: {
      red: numberFromUnknown(flashColor.red, 255),
      green: numberFromUnknown(flashColor.green, 255),
      blue: numberFromUnknown(flashColor.blue, 255),
      alpha: numberFromUnknown(flashColor.alpha, 255)
    },
    flashDuration: numberFromUnknown(record.flashDuration, 5)
  };
};

const normalizeTimings = (value: unknown): RmvaTiming[] => (Array.isArray(value) ? value.map(normalizeTiming) : []);

const cloneTiming = (timing: RmvaTiming): RmvaTiming => ({
  frame: timing.frame,
  se: { ...timing.se },
  flashScope: timing.flashScope,
  flashColor: { ...timing.flashColor },
  flashDuration: timing.flashDuration
});

const defaultTiming = (): RmvaTiming => ({
  frame: currentFrame.value,
  se: { name: '', volume: 80, pitch: 100 },
  flashScope: 0,
  flashColor: { red: 255, green: 255, blue: 255, alpha: 255 },
  flashDuration: 5
});

const replaceFrame = (sourceFrames: RmvaFrame[], index: number, frame: RmvaFrame): RmvaFrame[] => (
  sourceFrames.map((sourceFrame, frameIndex) => (frameIndex === index ? frame : sourceFrame))
);

const commitFrames = (nextFrames: RmvaFrame[]): void => {
  if (rowContext) {
    rowContext.setFields({ [props.field.name]: nextFrames, frameMax: nextFrames.length });
  } else {
    emit('update:modelValue', nextFrames);
  }
};

const commitTimings = (nextTimings: RmvaTiming[]): void => {
  timings.value = nextTimings.map(cloneTiming);
  if (rowContext) rowContext.setFields({ timings: timings.value.map(cloneTiming) });
};

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Unable to load ${url}`));
  img.src = url;
});

const loadSheets = async (): Promise<void> => {
  const generation = loadGeneration + 1;
  loadGeneration = generation;
  sheet1.value = null;
  sheet2.value = null;

  const [url1, url2] = await Promise.all([
    animation1Name.value ? resolveGraphicUrl(animation1Name.value, 'Animations', graphicsDir.value, rtpPath.value) : Promise.resolve(undefined),
    animation2Name.value ? resolveGraphicUrl(animation2Name.value, 'Animations', graphicsDir.value, rtpPath.value) : Promise.resolve(undefined)
  ]);
  if (generation !== loadGeneration) return;

  const loads: Promise<void>[] = [];
  if (url1) {
    loads.push(loadImage(url1).then((img) => { if (generation === loadGeneration) sheet1.value = img; }).catch(() => undefined));
  }
  if (url2) {
    loads.push(loadImage(url2).then((img) => { if (generation === loadGeneration) sheet2.value = img; }).catch(() => undefined));
  }
  await Promise.all(loads);
  if (generation !== loadGeneration) return;
  noGraphic.value = !sheet1.value && !sheet2.value;
  draw();
};

const drawSheet = (ctx: CanvasRenderingContext2D, frame: RmvaFrame, img: HTMLImageElement, hue: number): void => {
  const cols = sheetColumns(img.naturalWidth || img.width);
  ctx.filter = hue !== 0 ? `hue-rotate(${hue}deg)` : 'none';
  for (let c = 0; c < frame.cellMax; c += 1) {
    const cell = decodeCell(frame, c);
    if (!cell) continue;
    const rect = cellSourceRect(cell.pattern, cols);
    const drawSize = rect.size * (cell.scale / 100);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, cell.opacity / 255));
    ctx.globalCompositeOperation = cell.blend === 1 ? 'lighter' : 'source-over';
    // Center of the view + the cell's pixel offset, all in the scaled space.
    ctx.translate(viewW.value / 2 + cell.x * scale.value, viewH.value / 2 + cell.y * scale.value);
    if (cell.rotation !== 0) ctx.rotate((cell.rotation * Math.PI) / 180);
    if (cell.flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      rect.sx, rect.sy, rect.size, rect.size,
      (-drawSize / 2) * scale.value, (-drawSize / 2) * scale.value, drawSize * scale.value, drawSize * scale.value
    );
    ctx.restore();
  }
  ctx.filter = 'none';
};

const selectedCell = computed<RmvaCell | undefined>(() => {
  if (dragDraftCell.value) return dragDraftCell.value;
  const index = selectedCellIndex.value;
  const frame = frames.value[currentFrame.value];
  if (index === undefined || !frame) return undefined;
  return decodeCell(frame, index);
});

const frameWithDraft = (frame: RmvaFrame): RmvaFrame => {
  const index = selectedCellIndex.value;
  const draft = dragDraftCell.value;
  return index === undefined || !draft ? frame : encodeCell(frame, index, draft);
};

const drawSelection = (ctx: CanvasRenderingContext2D, frame: RmvaFrame): void => {
  if (!editMode.value) return;
  const index = selectedCellIndex.value;
  if (index === undefined) return;
  const cell = decodeCell(frame, index);
  if (!cell) return;

  const half = (CELL_SIZE * (cell.scale / 100) * scale.value) / 2;
  ctx.save();
  ctx.translate(viewW.value / 2 + cell.x * scale.value, viewH.value / 2 + cell.y * scale.value);
  if (cell.rotation !== 0) ctx.rotate((cell.rotation * Math.PI) / 180);
  if (cell.flip) ctx.scale(-1, 1);
  ctx.strokeStyle = '#58a6ff';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(-half, -half, half * 2, half * 2);
  ctx.setLineDash([]);
  ctx.restore();
};

const flashRgba = (color: { red: number; green: number; blue: number; alpha: number }): string => (
  `rgba(${color.red}, ${color.green}, ${color.blue}, ${Math.max(0, Math.min(1, color.alpha / 255))})`
);

/** Draw the target battler centered, contain-fit to ~80% of the view. */
const drawTarget = (ctx: CanvasRenderingContext2D, img: HTMLImageElement): void => {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return;
  const maxSize = Math.min(viewW.value, viewH.value) * 0.8;
  const fit = Math.min(maxSize / naturalW, maxSize / naturalH, 1);
  const drawW = naturalW * fit;
  const drawH = naturalH * fit;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, (viewW.value - drawW) / 2, (viewH.value - drawH) / 2, drawW, drawH);
  ctx.restore();
};

const draw = (): void => {
  const el = canvas.value;
  if (!el) return;
  const ctx = el.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, viewW.value, viewH.value);

  // Flash effects are computed from the current frame so they work while playing
  // AND while scrubbing/editing. Order (per Oracle): clear -> battler -> target
  // flash (clipped to battler via source-atop) -> cells -> screen flash.
  const flash: FlashState = flashStateAt(timings.value, currentFrame.value);

  const target = targetImage.value;
  if (target && !flash.hideTarget) {
    drawTarget(ctx, target);
    if (flash.target && flash.target.alpha > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = flashRgba(flash.target);
      ctx.fillRect(0, 0, viewW.value, viewH.value);
      ctx.restore();
    }
  }

  const frame = frames.value[currentFrame.value];
  const renderFrame = frame ? frameWithDraft(frame) : undefined;
  if (renderFrame) {
    if (sheet1.value) drawSheet(ctx, renderFrame, sheet1.value, animation1Hue.value);
    if (sheet2.value) drawSheet(ctx, renderFrame, sheet2.value, animation2Hue.value);
  }

  if (flash.screen && flash.screen.alpha > 0) {
    ctx.save();
    // source-atop: tint only the pixels already drawn (battler + cells), so the
    // transparent canvas background and the transparent parts of each sprite stay
    // transparent instead of being filled with the flash colour.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = flashRgba(flash.screen);
    ctx.fillRect(0, 0, viewW.value, viewH.value);
    ctx.restore();
  }

  // Editor-only selection outline is drawn last so a screen flash never hides it.
  if (renderFrame) drawSelection(ctx, renderFrame);
};

const tick = (now: number): void => {
  if (!isPlaying.value || editMode.value) return;
  if (now - lastTick >= FRAME_MS) {
    lastTick = now;
    if (frameCount.value > 0) {
      currentFrame.value = (currentFrame.value + 1) % frameCount.value;
      draw();
    }
  }
  rafId = requestAnimationFrame(tick);
};

const play = (): void => {
  if (editMode.value || isPlaying.value || frameCount.value === 0) return;
  isPlaying.value = true;
  lastTick = 0;
  rafId = requestAnimationFrame(tick);
};

const pause = (): void => {
  isPlaying.value = false;
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
};

const togglePlay = (): void => {
  if (isPlaying.value) pause();
  else play();
};

const setEditMode = (nextEditMode: boolean): void => {
  if (nextEditMode) {
    pause();
    editMode.value = true;
  } else {
    editMode.value = false;
    selectedCellIndex.value = undefined;
    dragDraftCell.value = undefined;
    dragState = undefined;
  }
  draw();
};

const stepBy = (delta: number): void => {
  pause();
  if (frameCount.value === 0) return;
  currentFrame.value = (currentFrame.value + delta + frameCount.value) % frameCount.value;
  draw();
};

const seek = (index: number): void => {
  pause();
  currentFrame.value = Math.max(0, Math.min(frameCount.value - 1, index));
  selectedCellIndex.value = undefined;
  dragDraftCell.value = undefined;
  dragState = undefined;
  draw();
};

const canvasPoint = (event: PointerEvent): { px: number; py: number } | undefined => {
  const el = canvas.value;
  if (!el) return undefined;
  const rect = el.getBoundingClientRect();
  const rectWidth = rect.width > 0 ? rect.width : el.width;
  const rectHeight = rect.height > 0 ? rect.height : el.height;
  if (rectWidth <= 0 || rectHeight <= 0) return undefined;
  const px = (event.clientX - rect.left) * (el.width / rectWidth);
  const py = (event.clientY - rect.top) * (el.height / rectHeight);
  return { px, py };
};

const hitTestCell = (px: number, py: number): number | undefined => {
  const frame = frames.value[currentFrame.value];
  if (!frame) return undefined;

  for (let cellIndex = frame.cellMax - 1; cellIndex >= 0; cellIndex -= 1) {
    const cell = decodeCell(frame, cellIndex);
    if (!cell) continue;
    const centerX = viewW.value / 2 + cell.x * scale.value;
    const centerY = viewH.value / 2 + cell.y * scale.value;
    let lx = px - centerX;
    let ly = py - centerY;
    if (cell.rotation !== 0) {
      const rotationRad = (-cell.rotation * Math.PI) / 180;
      const cos = Math.cos(rotationRad);
      const sin = Math.sin(rotationRad);
      const rotatedX = lx * cos - ly * sin;
      const rotatedY = lx * sin + ly * cos;
      lx = rotatedX;
      ly = rotatedY;
    }
    if (cell.flip) lx = -lx;
    const half = (CELL_SIZE * (cell.scale / 100) * scale.value) / 2;
    if (Math.abs(lx) <= half && Math.abs(ly) <= half) return cellIndex;
  }

  return undefined;
};

const onCanvasPointerDown = (event: PointerEvent): void => {
  if (!editMode.value) return;
  event.stopPropagation();
  const point = canvasPoint(event);
  if (!point) return;
  const hit = hitTestCell(point.px, point.py);
  selectedCellIndex.value = hit;
  dragDraftCell.value = undefined;
  dragState = undefined;

  const el = canvas.value;
  if (el && typeof el.focus === 'function') el.focus();
  if (el && typeof el.setPointerCapture === 'function') el.setPointerCapture(event.pointerId);

  const frame = frames.value[currentFrame.value];
  const cell = hit === undefined || !frame ? undefined : decodeCell(frame, hit);
  if (cell) {
    const draft = { ...cell };
    dragDraftCell.value = draft;
    dragState = { pointerId: event.pointerId, startPx: point.px, startPy: point.py, startCell: draft };
  }
  draw();
};

const onCanvasPointerMove = (event: PointerEvent): void => {
  if (!editMode.value || !dragState || dragState.pointerId !== event.pointerId) return;
  event.stopPropagation();
  const point = canvasPoint(event);
  if (!point) return;
  const dx = (point.px - dragState.startPx) / scale.value;
  const dy = (point.py - dragState.startPy) / scale.value;
  dragDraftCell.value = { ...dragState.startCell, x: dragState.startCell.x + dx, y: dragState.startCell.y + dy };
  draw();
};

const commitDrag = (event: PointerEvent): void => {
  if (!editMode.value || !dragState || dragState.pointerId !== event.pointerId) return;
  event.stopPropagation();
  const draft = dragDraftCell.value;
  const index = selectedCellIndex.value;
  const frame = frames.value[currentFrame.value];
  dragState = undefined;
  dragDraftCell.value = undefined;
  if (!draft || index === undefined || !frame) {
    draw();
    return;
  }
  commitFrames(replaceFrame(frames.value, currentFrame.value, encodeCell(frame, index, { x: draft.x, y: draft.y })));
  draw();
};

const cancelDrag = (event?: PointerEvent | KeyboardEvent): void => {
  if (event) event.stopPropagation();
  dragState = undefined;
  dragDraftCell.value = undefined;
  draw();
};

const updateSelectedCellNumber = (param: CellNumberParam, event: Event): void => {
  const value = parseNumberInput(event);
  if (value === undefined) return;
  const frame = frames.value[currentFrame.value];
  const index = selectedCellIndex.value;
  if (!frame || index === undefined) return;
  commitFrames(replaceFrame(frames.value, currentFrame.value, encodeCell(frame, index, { [param]: value })));
};

const updateSelectedCellFlip = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const frame = frames.value[currentFrame.value];
  const index = selectedCellIndex.value;
  if (!frame || index === undefined) return;
  commitFrames(replaceFrame(frames.value, currentFrame.value, encodeCell(frame, index, { flip: target.checked })));
};

const addCurrentCell = (): void => {
  const frame = frames.value[currentFrame.value];
  if (!frame) return;
  const nextFrame = addCell(frame);
  selectedCellIndex.value = Math.max(0, nextFrame.cellMax - 1);
  commitFrames(replaceFrame(frames.value, currentFrame.value, nextFrame));
  draw();
};

const deleteSelectedCell = (): void => {
  const frame = frames.value[currentFrame.value];
  const index = selectedCellIndex.value;
  if (!frame || index === undefined) return;
  const nextFrame = removeCell(frame, index);
  selectedCellIndex.value = nextFrame.cellMax === 0 ? undefined : Math.min(index, nextFrame.cellMax - 1);
  dragDraftCell.value = undefined;
  dragState = undefined;
  commitFrames(replaceFrame(frames.value, currentFrame.value, nextFrame));
  draw();
};

const insertCurrentFrame = (): void => {
  const nextFrames = insertFrame(frames.value, currentFrame.value + 1);
  selectedCellIndex.value = undefined;
  commitFrames(nextFrames);
};

const duplicateCurrentFrame = (): void => {
  const nextFrames = duplicateFrame(frames.value, currentFrame.value);
  selectedCellIndex.value = undefined;
  commitFrames(nextFrames);
};

const deleteCurrentFrame = (): void => {
  const nextFrames = deleteFrame(frames.value, currentFrame.value);
  currentFrame.value = Math.max(0, Math.min(currentFrame.value, nextFrames.length - 1));
  selectedCellIndex.value = undefined;
  commitFrames(nextFrames);
};

const addTiming = (): void => {
  commitTimings([...timings.value.map(cloneTiming), defaultTiming()]);
};

const removeTiming = (index: number): void => {
  commitTimings(timings.value.filter((_timing, timingIndex) => timingIndex !== index).map(cloneTiming));
};

const updateTimingNumber = (index: number, field: TimingNumberField, event: Event): void => {
  const value = parseNumberInput(event);
  if (value === undefined) return;
  const next = timings.value.map(cloneTiming);
  const timing = next[index];
  if (!timing) return;
  if (field === 'frame') timing.frame = value;
  if (field === 'flashScope') timing.flashScope = value;
  if (field === 'flashDuration') timing.flashDuration = value;
  commitTimings(next);
};

const updateTimingSeName = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement)) return;
  const next = timings.value.map(cloneTiming);
  const timing = next[index];
  if (!timing) return;
  timing.se.name = target.value;
  commitTimings(next);
};

const updateTimingSeNumber = (index: number, field: TimingSeNumberField, event: Event): void => {
  const value = parseNumberInput(event);
  if (value === undefined) return;
  const next = timings.value.map(cloneTiming);
  const timing = next[index];
  if (!timing) return;
  if (field === 'volume') timing.se.volume = value;
  if (field === 'pitch') timing.se.pitch = value;
  commitTimings(next);
};

const updateTimingColor = (index: number, field: TimingColorField, event: Event): void => {
  const value = parseNumberInput(event);
  if (value === undefined) return;
  const next = timings.value.map(cloneTiming);
  const timing = next[index];
  if (!timing) return;
  timing.flashColor[field] = value;
  commitTimings(next);
};

const timingSwatch = (timing: RmvaTiming): string => `rgb(${timing.flashColor.red}, ${timing.flashColor.green}, ${timing.flashColor.blue})`;

const loadSeNames = async (): Promise<void> => {
  const seDir = `${graphicsDir.value.replace(/[\\/]Graphics\/?$/, '')}/Audio/SE`;
  const entries = await readAssetDirectory(seDir);
  seNames.value = entries
    .filter((entry) => entry.isFile && /\.(ogg|m4a|wav)$/i.test(entry.name))
    .map((entry) => entry.name.replace(/\.(ogg|m4a|wav)$/i, ''))
    .sort((left, right) => left.localeCompare(right));
};

const loadBattlerNames = async (): Promise<void> => {
  battlerNames.value = await listGraphicNames('Battlers', graphicsDir.value, rtpPath.value);
};

let targetGeneration = 0;
const resolveTarget = async (): Promise<void> => {
  const generation = targetGeneration + 1;
  targetGeneration = generation;
  if (targetName.value.length === 0) {
    targetImage.value = null;
    draw();
    return;
  }
  const url = await resolveGraphicUrl(targetName.value, 'Battlers', graphicsDir.value, rtpPath.value);
  if (generation !== targetGeneration) return;
  if (!url) {
    targetImage.value = null;
    draw();
    return;
  }
  try {
    const img = await loadImage(url);
    if (generation !== targetGeneration) return;
    targetImage.value = img;
  } catch {
    if (generation === targetGeneration) targetImage.value = null;
  }
  draw();
};

const onTargetChange = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  targetName.value = target.value;
};

watch([animation1Name, animation2Name, graphicsDir, rtpPath], () => {
  currentFrame.value = 0;
  void loadSheets();
}, { immediate: true });

watch([frames, animation1Hue, animation2Hue], () => {
  if (currentFrame.value >= frameCount.value) currentFrame.value = 0;
  const frame = frames.value[currentFrame.value];
  if (selectedCellIndex.value !== undefined && (!frame || selectedCellIndex.value >= frame.cellMax)) selectedCellIndex.value = undefined;
  draw();
});

watch(canvas, () => { draw(); });

watch(() => rowContext?.row.value.timings, (value) => {
  timings.value = normalizeTimings(value);
}, { immediate: true });

watch(graphicsDir, () => {
  void loadSeNames();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadBattlerNames();
}, { immediate: true });

watch([targetName, graphicsDir, rtpPath], () => {
  void resolveTarget();
}, { immediate: true });

const measureStage = (): void => {
  const el = stage.value;
  if (!el) return;
  // The stage has 12px padding; the canvas fills the content box.
  const styles = typeof getComputedStyle === 'function' ? getComputedStyle(el) : undefined;
  const padX = styles ? parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight) : 0;
  const padY = styles ? parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom) : 0;
  const w = Math.round(el.clientWidth - (Number.isFinite(padX) ? padX : 0));
  const h = Math.round(el.clientHeight - (Number.isFinite(padY) ? padY : 0));
  // Only adopt a real measurement; headless/jsdom yields 0 -> keep the default.
  if (w > 0 && h > 0) {
    viewW.value = Math.max(MIN_VIEW, w);
    viewH.value = Math.max(MIN_VIEW, h);
    draw();
  }
};

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && stage.value) {
    resizeObserver = new ResizeObserver(() => { measureStage(); });
    resizeObserver.observe(stage.value);
  }
  measureStage();
});

onBeforeUnmount(() => {
  pause();
  resizeObserver?.disconnect();
  resizeObserver = undefined;
});
</script>

<template>
  <div
    class="rmva-animation-editor"
    :data-field="field.name"
  >
    <div
      ref="stage"
      class="rmva-animation-editor__stage"
    >
      <canvas
        ref="canvas"
        class="rmva-animation-editor__canvas"
        :width="viewW"
        :height="viewH"
        tabindex="0"
        style="touch-action: none"
        @pointerdown="onCanvasPointerDown"
        @pointermove="onCanvasPointerMove"
        @pointerup="commitDrag"
        @pointercancel="cancelDrag"
        @lostpointercapture="cancelDrag"
        @keydown.esc="cancelDrag"
      />
      <p
        v-if="noGraphic"
        class="rmva-animation-editor__empty"
      >
        {{ $t('schemaWidgets.animation.noGraphic') }}
      </p>
    </div>

    <label class="rmva-animation-editor__target-picker">
      <span>{{ $t('schemaWidgets.animation.target') }}</span>
      <select
        class="schema-widget__control"
        data-editor-target="battler"
        :value="targetName"
        @change="onTargetChange"
      >
        <option value="">{{ $t('schemaWidgets.animation.targetNone') }}</option>
        <option
          v-for="name in battlerNames"
          :key="name"
          :value="name"
        >{{ name }}</option>
      </select>
    </label>

    <div
      class="rmva-animation-editor__modes"
      role="group"
      :aria-label="$t('schemaWidgets.animation.editMode')"
    >
      <button
        type="button"
        class="rmva-animation-editor__btn rmva-animation-editor__mode rmva-animation-editor__mode--play"
        :class="{ 'rmva-animation-editor__mode--active': !editMode }"
        @click="setEditMode(false)"
      >
        {{ $t('schemaWidgets.animation.playMode') }}
      </button>
      <button
        type="button"
        class="rmva-animation-editor__btn rmva-animation-editor__mode rmva-animation-editor__mode--edit"
        :class="{ 'rmva-animation-editor__mode--active': editMode }"
        @click="setEditMode(true)"
      >
        {{ $t('schemaWidgets.animation.editMode') }}
      </button>
    </div>

    <div class="rmva-animation-editor__controls">
      <button
        type="button"
        class="rmva-animation-editor__btn"
        :aria-label="$t('schemaWidgets.animation.stepBack')"
        :disabled="frameCount === 0"
        @click="stepBy(-1)"
      >
        ⏮
      </button>
      <button
        type="button"
        class="rmva-animation-editor__btn rmva-animation-editor__btn--play"
        :aria-label="isPlaying ? $t('schemaWidgets.animation.pause') : $t('schemaWidgets.animation.play')"
        :disabled="frameCount === 0 || editMode"
        @click="togglePlay"
      >
        {{ isPlaying ? '⏸' : '▶' }}
      </button>
      <button
        type="button"
        class="rmva-animation-editor__btn"
        :aria-label="$t('schemaWidgets.animation.stepForward')"
        :disabled="frameCount === 0"
        @click="stepBy(1)"
      >
        ⏭
      </button>
      <span class="rmva-animation-editor__counter">{{ frameCount === 0 ? 0 : currentFrame + 1 }} / {{ frameCount }}</span>
    </div>

    <div
      v-if="frameCount > 0"
      class="rmva-animation-editor__timeline"
      role="listbox"
      :aria-label="$t('schemaWidgets.animation.timeline')"
    >
      <button
        v-for="(_frame, index) in frames"
        :key="index"
        type="button"
        class="rmva-animation-editor__frame"
        :class="{ 'rmva-animation-editor__frame--active': index === currentFrame }"
        :data-frame="index"
        :aria-label="`${$t('schemaWidgets.animation.frame')} ${index + 1}`"
        @click="seek(index)"
      >
        {{ index + 1 }}
      </button>
    </div>
    <p
      v-else
      class="rmva-animation-editor__empty"
    >
      {{ $t('schemaWidgets.animation.noFrames') }}
    </p>

    <div
      v-if="editMode"
      class="rmva-animation-editor__edit"
    >
      <div class="rmva-animation-editor__edit-actions">
        <button
          type="button"
          class="rmva-animation-editor__btn"
          data-editor-action="insert-frame"
          @click="insertCurrentFrame"
        >
          {{ $t('schemaWidgets.animation.insertFrame') }}
        </button>
        <button
          type="button"
          class="rmva-animation-editor__btn"
          data-editor-action="duplicate-frame"
          :disabled="frameCount === 0"
          @click="duplicateCurrentFrame"
        >
          {{ $t('schemaWidgets.animation.duplicateFrame') }}
        </button>
        <button
          type="button"
          class="rmva-animation-editor__btn rmva-animation-editor__btn--danger"
          data-editor-action="delete-frame"
          :disabled="frameCount === 0"
          @click="deleteCurrentFrame"
        >
          {{ $t('schemaWidgets.animation.deleteFrame') }}
        </button>
      </div>

      <div class="rmva-animation-editor__cell-actions">
        <button
          type="button"
          class="rmva-animation-editor__btn"
          data-editor-action="add-cell"
          :disabled="frameCount === 0"
          @click="addCurrentCell"
        >
          {{ $t('schemaWidgets.animation.addCell') }}
        </button>
        <button
          type="button"
          class="rmva-animation-editor__btn rmva-animation-editor__btn--danger"
          data-editor-action="delete-cell"
          :disabled="selectedCellIndex === undefined"
          @click="deleteSelectedCell"
        >
          {{ $t('schemaWidgets.animation.deleteCell') }}
        </button>
      </div>

      <section
        v-if="selectedCell"
        class="rmva-animation-editor__cell-panel"
      >
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellPattern') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="pattern"
            type="number"
            step="any"
            :value="selectedCell.pattern"
            @input="updateSelectedCellNumber('pattern', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellX') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="x"
            type="number"
            step="any"
            :value="selectedCell.x"
            @input="updateSelectedCellNumber('x', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellY') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="y"
            type="number"
            step="any"
            :value="selectedCell.y"
            @input="updateSelectedCellNumber('y', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellScale') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="scale"
            type="number"
            step="any"
            :value="selectedCell.scale"
            @input="updateSelectedCellNumber('scale', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellRotation') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="rotation"
            type="number"
            step="any"
            :value="selectedCell.rotation"
            @input="updateSelectedCellNumber('rotation', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field rmva-animation-editor__field--checkbox">
          <span>{{ $t('schemaWidgets.animation.cellFlip') }}</span>
          <input
            class="schema-widget__checkbox"
            data-cell-param="flip"
            type="checkbox"
            :checked="selectedCell.flip"
            @change="updateSelectedCellFlip"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellOpacity') }}</span>
          <input
            class="schema-widget__control"
            data-cell-param="opacity"
            type="number"
            min="0"
            max="255"
            step="any"
            :value="selectedCell.opacity"
            @input="updateSelectedCellNumber('opacity', $event)"
          >
        </label>
        <label class="rmva-animation-editor__field">
          <span>{{ $t('schemaWidgets.animation.cellBlend') }}</span>
          <select
            class="schema-widget__control"
            data-cell-param="blend"
            :value="selectedCell.blend"
            @change="updateSelectedCellNumber('blend', $event)"
          >
            <option value="0">{{ $t('schemaWidgets.animation.blendNormal') }}</option>
            <option value="1">{{ $t('schemaWidgets.animation.blendAdd') }}</option>
            <option value="2">{{ $t('schemaWidgets.animation.blendSub') }}</option>
          </select>
        </label>
      </section>
      <p
        v-else
        class="rmva-animation-editor__hint"
      >
        {{ $t('schemaWidgets.animation.selectCellHint') }}
      </p>

      <details
        class="rmva-animation-editor__timings"
        open
      >
        <summary>{{ $t('schemaWidgets.animation.timings') }}</summary>
        <div class="rmva-animation-editor__timing-list">
          <article
            v-for="(timing, timingIndex) in timings"
            :key="timingIndex"
            class="rmva-animation-editor__timing"
          >
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.timingFrame') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="frame"
                type="number"
                step="any"
                :value="timing.frame"
                @input="updateTimingNumber(timingIndex, 'frame', $event)"
              >
            </label>
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.seName') }}</span>
              <select
                v-if="seNames.length > 0"
                class="schema-widget__control"
                data-timing-field="se-name"
                :value="timing.se.name"
                @change="updateTimingSeName(timingIndex, $event)"
              >
                <option value="" />
                <option
                  v-for="name in seNames"
                  :key="name"
                  :value="name"
                >{{ name }}</option>
              </select>
              <input
                v-else
                class="schema-widget__control"
                data-timing-field="se-name"
                type="text"
                :value="timing.se.name"
                autocomplete="off"
                @input="updateTimingSeName(timingIndex, $event)"
              >
            </label>
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.seVolume') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="se-volume"
                type="number"
                step="any"
                :value="timing.se.volume"
                @input="updateTimingSeNumber(timingIndex, 'volume', $event)"
              >
            </label>
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.sePitch') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="se-pitch"
                type="number"
                step="any"
                :value="timing.se.pitch"
                @input="updateTimingSeNumber(timingIndex, 'pitch', $event)"
              >
            </label>
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.flashScope') }}</span>
              <select
                class="schema-widget__control"
                data-timing-field="flash-scope"
                :value="timing.flashScope"
                @change="updateTimingNumber(timingIndex, 'flashScope', $event)"
              >
                <option value="0">{{ $t('schemaWidgets.animation.flashNone') }}</option>
                <option value="1">{{ $t('schemaWidgets.animation.flashTarget') }}</option>
                <option value="2">{{ $t('schemaWidgets.animation.flashScreen') }}</option>
                <option value="3">{{ $t('schemaWidgets.animation.flashDelete') }}</option>
              </select>
            </label>
            <div
              class="rmva-animation-editor__color-group"
              :aria-label="$t('schemaWidgets.animation.flashColor')"
            >
              <span class="rmva-animation-editor__color-title">{{ $t('schemaWidgets.animation.flashColor') }}</span>
              <span
                class="rmva-animation-editor__swatch"
                :style="{ background: timingSwatch(timing) }"
              />
              <label class="rmva-animation-editor__field">
                <span>R</span>
                <input
                  class="schema-widget__control"
                  data-timing-field="flash-red"
                  type="number"
                  min="0"
                  max="255"
                  step="any"
                  :value="timing.flashColor.red"
                  @input="updateTimingColor(timingIndex, 'red', $event)"
                >
              </label>
              <label class="rmva-animation-editor__field">
                <span>G</span>
                <input
                  class="schema-widget__control"
                  data-timing-field="flash-green"
                  type="number"
                  min="0"
                  max="255"
                  step="any"
                  :value="timing.flashColor.green"
                  @input="updateTimingColor(timingIndex, 'green', $event)"
                >
              </label>
              <label class="rmva-animation-editor__field">
                <span>B</span>
                <input
                  class="schema-widget__control"
                  data-timing-field="flash-blue"
                  type="number"
                  min="0"
                  max="255"
                  step="any"
                  :value="timing.flashColor.blue"
                  @input="updateTimingColor(timingIndex, 'blue', $event)"
                >
              </label>
              <label class="rmva-animation-editor__field">
                <span>A</span>
                <input
                  class="schema-widget__control"
                  data-timing-field="flash-alpha"
                  type="number"
                  min="0"
                  max="255"
                  step="any"
                  :value="timing.flashColor.alpha"
                  @input="updateTimingColor(timingIndex, 'alpha', $event)"
                >
              </label>
            </div>
            <label class="rmva-animation-editor__field">
              <span>{{ $t('schemaWidgets.animation.flashDuration') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="flash-duration"
                type="number"
                step="any"
                :value="timing.flashDuration"
                @input="updateTimingNumber(timingIndex, 'flashDuration', $event)"
              >
            </label>
            <button
              type="button"
              class="rmva-animation-editor__btn rmva-animation-editor__btn--danger"
              data-editor-action="remove-timing"
              @click="removeTiming(timingIndex)"
            >
              {{ $t('schemaWidgets.animation.removeTiming') }}
            </button>
          </article>
        </div>
        <button
          type="button"
          class="rmva-animation-editor__btn"
          data-editor-action="add-timing"
          @click="addTiming"
        >
          {{ $t('schemaWidgets.animation.addTiming') }}
        </button>
      </details>
    </div>
  </div>
</template>

<style scoped>
.rmva-animation-editor {
  display: grid;
  gap: 10px;
  color: #e6edf3;
  font-size: 13px;
}

.rmva-animation-editor__stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #30363d;
  border-radius: 10px;
  background:
    repeating-conic-gradient(#0d1117 0% 25%, #161b22 0% 50%) 50% / 24px 24px;
  padding: 12px;
  min-height: 360px;
  aspect-ratio: 1 / 1;
}

.rmva-animation-editor__canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  outline: none;
}

.rmva-animation-editor__target-picker {
  display: grid;
  gap: 5px;
  max-width: 240px;
  color: #8b949e;
  font-size: 12px;
  font-weight: 600;
}

.rmva-animation-editor__canvas:focus-visible {
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.28);
}

.rmva-animation-editor__empty {
  margin: 0;
  color: #8b949e;
  font-size: 13px;
  font-style: italic;
}

.rmva-animation-editor__stage .rmva-animation-editor__empty {
  position: absolute;
}

.rmva-animation-editor__controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rmva-animation-editor__modes,
.rmva-animation-editor__edit-actions,
.rmva-animation-editor__cell-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rmva-animation-editor__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 32px;
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #161b22;
  color: #e6edf3;
  font-size: 14px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
}

.rmva-animation-editor__btn:hover:not(:disabled),
.rmva-animation-editor__btn:focus-visible {
  border-color: #58a6ff;
  background: #21262d;
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.18);
}

.rmva-animation-editor__btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.rmva-animation-editor__btn--danger:hover:not(:disabled),
.rmva-animation-editor__btn--danger:focus-visible {
  border-color: #f85149;
  color: #f85149;
}

.rmva-animation-editor__btn--play {
  color: #58a6ff;
  font-weight: 700;
}

.rmva-animation-editor__mode--active {
  border-color: #58a6ff;
  background: rgba(88, 166, 255, 0.16);
  color: #58a6ff;
  box-shadow: inset 0 0 0 1px rgba(88, 166, 255, 0.45);
}

.rmva-animation-editor__counter {
  margin-left: 4px;
  color: #8b949e;
  font-size: 12px;
  font-weight: 600;
}

.rmva-animation-editor__timeline {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-height: 96px;
  overflow: auto;
  padding: 6px;
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #0d1117;
}

.rmva-animation-editor__frame {
  min-width: 26px;
  height: 26px;
  border: 1px solid #30363d;
  border-radius: 6px;
  background: #161b22;
  color: #8b949e;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, background 0.16s ease, color 0.16s ease;
}

.rmva-animation-editor__frame:hover,
.rmva-animation-editor__frame:focus-visible {
  border-color: #58a6ff;
  color: #e6edf3;
}

.rmva-animation-editor__frame--active {
  border-color: #58a6ff;
  background: rgba(88, 166, 255, 0.16);
  color: #58a6ff;
  box-shadow: inset 0 0 0 1px rgba(88, 166, 255, 0.45);
}

.rmva-animation-editor__edit {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid #30363d;
  border-radius: 10px;
  background: rgba(13, 17, 23, 0.76);
}

.rmva-animation-editor__cell-panel,
.rmva-animation-editor__timing,
.rmva-animation-editor__color-group {
  display: grid;
  gap: 8px;
  border: 1px solid #30363d;
  border-radius: 10px;
  background: #0d1117;
  padding: 10px;
}

.rmva-animation-editor__cell-panel {
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
}

.rmva-animation-editor__field {
  display: grid;
  gap: 5px;
  color: #8b949e;
  font-size: 12px;
  font-weight: 600;
}

.rmva-animation-editor__field--checkbox {
  align-content: end;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.schema-widget__control {
  width: 100%;
  box-sizing: border-box;
  background: #0d1117;
  border: 1px solid #30363d;
  color: #e6edf3;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.schema-widget__control::placeholder {
  color: #8b949e;
}

.schema-widget__control:focus {
  border-color: #58a6ff;
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.18);
}

.schema-widget__checkbox {
  width: 16px;
  height: 16px;
  accent-color: #58a6ff;
  background: #0d1117;
  border: 1px solid #30363d;
  color: #e6edf3;
}

.schema-widget__checkbox:focus-visible {
  outline: 2px solid rgba(88, 166, 255, 0.6);
  outline-offset: 2px;
}

.rmva-animation-editor__hint {
  margin: 0;
  color: #8b949e;
  font-size: 12px;
  font-style: italic;
}

.rmva-animation-editor__timings {
  display: grid;
  gap: 10px;
}

.rmva-animation-editor__timings summary {
  color: #e6edf3;
  cursor: pointer;
  font-weight: 700;
}

.rmva-animation-editor__timing-list {
  display: grid;
  gap: 8px;
  margin: 10px 0;
}

.rmva-animation-editor__timing {
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
}

.rmva-animation-editor__color-group {
  grid-column: 1 / -1;
  grid-template-columns: auto 28px repeat(4, minmax(72px, 1fr));
  align-items: end;
}

.rmva-animation-editor__color-title {
  color: #8b949e;
  font-size: 12px;
  font-weight: 700;
}

.rmva-animation-editor__swatch {
  width: 28px;
  height: 28px;
  border: 1px solid #30363d;
  border-radius: 8px;
  box-shadow: inset 0 0 0 1px rgba(230, 237, 243, 0.12);
}
</style>
