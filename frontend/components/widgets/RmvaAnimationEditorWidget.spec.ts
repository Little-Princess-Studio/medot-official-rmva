import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { computed, createApp, defineComponent, nextTick, provide, type App } from 'vue';
import { ROW_CONTEXT_KEY, type RowContext } from '@core/schema/rowContext';
import { useProjectStore } from '@core/store/useProjectStore';
import { decodeCell, type RmvaFrame } from '../../database/animationPlayer';
import RmvaAnimationEditorWidget from './RmvaAnimationEditorWidget.vue';

const fsMocks = vi.hoisted(() => ({ readDir: vi.fn() }));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: fsMocks.readDir,
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  readFile: vi.fn(),
  writeFile: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (absPath: string) => `asset://localhost/${absPath}`
}));

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

// A 1-cell frame in real column-major Table shape: pattern 0 at (0,0), full opacity.
const frame = (pattern: number) => ({
  cellMax: 1,
  cellData: { xsize: 1, ysize: 8, zsize: 1, data: [pattern, 0, 0, 100, 0, 0, 255, 0] }
});

const positionedFrame = (): RmvaFrame => ({
  cellMax: 2,
  cellData: {
    xsize: 2,
    ysize: 8,
    zsize: 1,
    data: [0, 1, -20, 30, 10, 12, 100, 80, 0, 45, 0, 1, 255, 180, 0, 1]
  }
});

const changeInput = (input: HTMLInputElement | HTMLSelectElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
};

const pointerEvent = (type: string, clientX: number, clientY: number, pointerId: number): Event => {
  const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
};

interface TimingPatch {
  timings?: Array<{
    frame?: number;
    se?: { name?: string; volume?: number; pitch?: number };
    flashDuration?: number;
  }>;
}

class MockImage extends EventTarget {
  width = 960;
  height = 192;
  naturalWidth = 960;
  naturalHeight = 192;
  onload: ((this: MockImage, ev: Event) => unknown) | null = null;
  onerror: ((this: MockImage, ev: Event) => unknown) | null = null;
  private currentSrc = '';
  get src(): string {
    return this.currentSrc;
  }
  set src(value: string) {
    this.currentSrc = value;
    // Battler sheets are square 256x256 in the harness; animation sheets 960x192.
    // Sizing by URL lets tests tell a battler draw apart from a sprite-sheet draw.
    if (/battlers/i.test(value)) {
      this.width = 256;
      this.height = 256;
      this.naturalWidth = 256;
      this.naturalHeight = 256;
    }
    queueMicrotask(() => {
      if (value.startsWith('asset://localhost/')) this.onload?.call(this, new Event('load'));
      else this.onerror?.call(this, new Event('error'));
    });
  }
}

const canvasContextStub = {
  clearRect: vi.fn(),
  drawImage: vi.fn(),
  fillRect: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  strokeRect: vi.fn(),
  setLineDash: vi.fn(),
  filter: 'none',
  fillStyle: '',
  globalAlpha: 1,
  getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
  putImageData: vi.fn(),
  globalCompositeOperation: 'source-over' as GlobalCompositeOperation,
  imageSmoothingEnabled: true,
  strokeStyle: '',
  lineWidth: 1
};

let originalImage: typeof Image;
let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
let rafCallbacks: FrameRequestCallback[] = [];

const flushAsync = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
    await nextTick();
  }
};

const mountEditor = (modelValue: unknown, row: Record<string, unknown>) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const setFields = vi.fn();
  const setField = vi.fn();
  const updateModelValue = vi.fn();
  const Harness = defineComponent({
    components: { Widget: RmvaAnimationEditorWidget },
    setup() {
      const context: RowContext = { row: computed(() => row), setField, setFields };
      provide(ROW_CONTEXT_KEY, context);
      return { field: { name: 'frames', label: 'Frames', type: 'json' }, modelValue, updateModelValue };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="updateModelValue" />'
  });
  const app = createApp(Harness);
  app.use(createPinia());
  app.mount(root);
  // Seed the project store so the resolver has paths.
  const store = useProjectStore();
  store.project.assetConfig.tilesetsDir = '/proj/Graphics';
  store.project.rtpPath = '/rtp';
  mountedApps.push(app);
  mountedRoots.push(root);
  return { root, setFields, updateModelValue };
};

const enterEditMode = async (root: HTMLElement): Promise<void> => {
  const editButton = root.querySelector<HTMLButtonElement>('.rmva-animation-editor__mode--edit');
  expect(editButton).not.toBeNull();
  editButton?.click();
  await nextTick();
};

const clickCanvas = (root: HTMLElement, clientX: number, clientY: number): void => {
  const canvas = root.querySelector<HTMLCanvasElement>('.rmva-animation-editor__canvas');
  expect(canvas).not.toBeNull();
  canvas?.dispatchEvent(pointerEvent('pointerdown', clientX, clientY, 7));
};

beforeEach(() => {
  setActivePinia(createPinia());
  fsMocks.readDir.mockReset();
  fsMocks.readDir.mockImplementation(async (dir: string) => {
    if (dir.includes('Animations')) return [{ name: 'Attack1.png', isFile: true }];
    if (dir.includes('Battlers')) return [{ name: 'Slime.png', isFile: true }, { name: 'Bat.png', isFile: true }];
    return [];
  });
  rafCallbacks = [];
  originalImage = globalThis.Image;
  globalThis.Image = MockImage as unknown as typeof Image;
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => canvasContextStub) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
    rafCallbacks.push(cb);
    return rafCallbacks.length;
  });
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
  canvasContextStub.drawImage.mockClear();
  canvasContextStub.clearRect.mockClear();
  canvasContextStub.strokeRect.mockClear();
  canvasContextStub.setLineDash.mockClear();
  canvasContextStub.fillRect.mockClear();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
  globalThis.Image = originalImage;
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  vi.restoreAllMocks();
});

describe('RmvaAnimationEditorWidget', () => {
  it('renders a canvas, play controls, and a timeline with one button per frame', async () => {
    const { root } = mountEditor([frame(0), frame(1), frame(2)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    expect(root.querySelector('.rmva-animation-editor__canvas')).not.toBeNull();
    expect(root.querySelector('.rmva-animation-editor__btn--play')).not.toBeNull();
    const frames = root.querySelectorAll('.rmva-animation-editor__frame');
    expect(frames).toHaveLength(3);
    // Frame counter shows "1 / 3".
    expect(root.querySelector('.rmva-animation-editor__counter')?.textContent).toContain('1 / 3');
  });

  it('composites the current frame (drawImage called after the sheet loads)', async () => {
    mountEditor([frame(0)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    expect(canvasContextStub.drawImage).toHaveBeenCalled();
  });

  it('advances the active frame when playing', async () => {
    const { root } = mountEditor([frame(0), frame(1)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    const playBtn = root.querySelector<HTMLButtonElement>('.rmva-animation-editor__btn--play');
    expect(playBtn).not.toBeNull();
    playBtn?.click();
    await nextTick();
    // One rAF tick with an advancing timestamp (frame step ~66ms) -> frame 0 -> 1.
    const cb1 = rafCallbacks.shift();
    cb1?.(1000);
    await nextTick();

    const active = root.querySelector('.rmva-animation-editor__frame--active');
    expect(active?.getAttribute('data-frame')).toBe('1');
  });

  it('scrubs to a clicked timeline frame and pauses', async () => {
    const { root } = mountEditor([frame(0), frame(1), frame(2)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    const frame2 = root.querySelector<HTMLButtonElement>('.rmva-animation-editor__frame[data-frame="2"]');
    expect(frame2).not.toBeNull();
    frame2?.click();
    await nextTick();

    expect(root.querySelector('.rmva-animation-editor__frame--active')?.getAttribute('data-frame')).toBe('2');
    expect(root.querySelector('.rmva-animation-editor__counter')?.textContent).toContain('3 / 3');
  });
  it('shows sound and flash timings next to frames and seeks to their frame without edit mode', async () => {
    const { root } = mountEditor([frame(0), frame(1), frame(2)], { animation1Name: 'Attack1', animation1Hue: 0, timings: [{ frame: 2, se: { name: '', volume: 80, pitch: 100 }, flashScope: 1, flashColor: { red: 255, green: 255, blue: 255, alpha: 128 }, flashDuration: 5 }] });
    await flushAsync();
    const timing = root.querySelector<HTMLButtonElement>('.rmva-animation-timings__badge');
    expect(timing).not.toBeNull();
    timing?.click();
    await nextTick();
    expect(root.querySelector('.rmva-animation-editor__frame--active')?.getAttribute('data-frame')).toBe('2');
    expect(root.querySelector('.rmva-animation-timings__card--current')).not.toBeNull();
  });

  it('shows a no-frames message when frames is empty', async () => {
    const { root } = mountEditor([], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    expect(root.textContent ?? '').toMatch(/No frames|无帧/);
    expect(root.querySelectorAll('.rmva-animation-editor__frame')).toHaveLength(0);
  });

  it('degrades when there is no graphic name in the row context', async () => {
    const { root } = mountEditor([frame(0)], { animation1Name: '', animation1Hue: 0 });
    await flushAsync();
    // No sheet -> no drawImage, and the canvas still renders without throwing.
    expect(root.querySelector('.rmva-animation-editor__canvas')).not.toBeNull();
  });

  it('toggles to edit mode, pauses playback, and reveals edit controls', async () => {
    const { root } = mountEditor([frame(0), frame(1)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    root.querySelector<HTMLButtonElement>('.rmva-animation-editor__btn--play')?.click();
    await nextTick();
    expect(root.querySelector<HTMLButtonElement>('.rmva-animation-editor__btn--play')?.textContent).toContain('⏸');

    await enterEditMode(root);

    expect(root.querySelector<HTMLButtonElement>('.rmva-animation-editor__btn--play')?.textContent).toContain('▶');
    expect(root.querySelector('.rmva-animation-editor__cell-actions')).not.toBeNull();
    expect(root.querySelector('.rmva-animation-editor__timings')).not.toBeNull();
  });

  it('selects a clicked cell and shows its parameter values', async () => {
    const { root } = mountEditor([positionedFrame()], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    await enterEditMode(root);

    clickCanvas(root, 144 + 30 * 1.5, 144 + 12 * 1.5);
    await nextTick();

    expect(root.querySelector<HTMLInputElement>('[data-cell-param="pattern"]')?.value).toBe('1');
    expect(root.querySelector<HTMLInputElement>('[data-cell-param="x"]')?.value).toBe('30');
    expect(root.querySelector<HTMLInputElement>('[data-cell-param="y"]')?.value).toBe('12');
    expect(root.querySelector<HTMLInputElement>('[data-cell-param="opacity"]')?.value).toBe('180');
  });

  it('commits a cell parameter edit once through row context and does not emit modelValue', async () => {
    const { root, setFields, updateModelValue } = mountEditor([positionedFrame()], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    await enterEditMode(root);
    clickCanvas(root, 144 + 30 * 1.5, 144 + 12 * 1.5);
    await nextTick();

    const xInput = root.querySelector<HTMLInputElement>('[data-cell-param="x"]');
    expect(xInput).not.toBeNull();
    if (xInput) changeInput(xInput, '44');
    await nextTick();

    expect(setFields).toHaveBeenCalledTimes(1);
    const patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(1);
    const nextFrame = patch?.frames?.[0];
    expect(nextFrame ? decodeCell(nextFrame, 1)?.x : undefined).toBe(44);
    expect(nextFrame ? decodeCell(nextFrame, 1)?.y : undefined).toBe(12);
    expect(updateModelValue).not.toHaveBeenCalled();
  });

  it('previews drag locally and commits the updated cell position once on pointerup', async () => {
    const { root, setFields } = mountEditor([positionedFrame()], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    await enterEditMode(root);

    const canvas = root.querySelector<HTMLCanvasElement>('.rmva-animation-editor__canvas');
    expect(canvas).not.toBeNull();
    canvas?.dispatchEvent(pointerEvent('pointerdown', 189, 162, 3));
    await nextTick();
    canvas?.dispatchEvent(pointerEvent('pointermove', 204, 153, 3));
    await nextTick();
    expect(setFields).not.toHaveBeenCalled();

    canvas?.dispatchEvent(pointerEvent('pointerup', 204, 153, 3));
    await nextTick();

    expect(setFields).toHaveBeenCalledTimes(1);
    const patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[] } | undefined;
    const nextFrame = patch?.frames?.[0];
    expect(nextFrame ? decodeCell(nextFrame, 1)?.x : undefined).toBe(40);
    expect(nextFrame ? decodeCell(nextFrame, 1)?.y : undefined).toBe(6);
  });

  it('adds and deletes cells through the single frame write path', async () => {
    const { root, setFields } = mountEditor([frame(0)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    await enterEditMode(root);

    root.querySelector<HTMLButtonElement>('[data-editor-action="add-cell"]')?.click();
    await nextTick();
    let patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(1);
    expect(patch?.frames?.[0]?.cellMax).toBe(2);

    setFields.mockClear();
    clickCanvas(root, 144, 144);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-editor-action="delete-cell"]')?.click();
    await nextTick();
    patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(1);
    expect(patch?.frames?.[0]?.cellMax).toBe(0);
  });

  it('inserts, duplicates, and deletes frames with frameMax synced', async () => {
    const { root, setFields } = mountEditor([frame(0), frame(1)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();
    await enterEditMode(root);

    root.querySelector<HTMLButtonElement>('[data-editor-action="insert-frame"]')?.click();
    await nextTick();
    let patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(3);
    expect(patch?.frames?.[1]?.cellMax).toBe(0);

    setFields.mockClear();
    root.querySelector<HTMLButtonElement>('[data-editor-action="duplicate-frame"]')?.click();
    await nextTick();
    patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(3);
    expect(patch?.frames?.[1]?.cellData.data).toEqual(frame(0).cellData.data);

    setFields.mockClear();
    root.querySelector<HTMLButtonElement>('[data-editor-action="delete-frame"]')?.click();
    await nextTick();
    patch = setFields.mock.calls[0]?.[0] as { frames?: RmvaFrame[]; frameMax?: number } | undefined;
    expect(patch?.frameMax).toBe(1);
    expect(patch?.frames).toHaveLength(1);
  });

  it('edits existing timings through the shared fixed-length editor and never adds or removes', async () => {
    const row = {
      animation1Name: 'Attack1',
      animation1Hue: 0,
      timings: [
        { frame: 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 0, flashColor: { red: 255, green: 255, blue: 255, alpha: 255 }, flashDuration: 5 }
      ]
    };
    const { root, setFields } = mountEditor([frame(0)], row);
    await flushAsync();
    await enterEditMode(root);

    // The byte-safe export blocks length changes, so no add/remove affordance exists.
    expect(root.querySelector('[data-editor-action="add-timing"]')).toBeNull();
    expect(root.querySelector('[data-editor-action="remove-timing"]')).toBeNull();

    const frameInput = root.querySelector<HTMLInputElement>('[data-timing-field="frame"]');
    expect(frameInput).not.toBeNull();
    if (frameInput) {
      frameInput.value = '2';
      frameInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await nextTick();

    const patch = setFields.mock.calls[0]?.[0] as TimingPatch | undefined;
    expect(patch?.timings).toHaveLength(1);
    expect(patch?.timings?.[0]?.frame).toBe(2);
  });

  it('shows a target picker and draws the chosen battler on the canvas', async () => {
    const { root } = mountEditor([frame(0)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    // A target picker is available (defaults to none).
    const picker = root.querySelector<HTMLSelectElement>('[data-editor-target="battler"]');
    expect(picker).not.toBeNull();

    // Its options include the battler names discovered under Graphics/Battlers.
    const optionValues = Array.from(picker?.querySelectorAll('option') ?? []).map((option) => option.value);
    expect(optionValues).toContain('Slime');
    expect(optionValues).toContain('Bat');

    // Choosing a battler loads it and draws it on the canvas (an extra drawImage).
    canvasContextStub.drawImage.mockClear();
    if (picker) changeInput(picker, 'Slime');
    await flushAsync();
    expect(canvasContextStub.drawImage).toHaveBeenCalled();
  });

  it('does not persist the chosen target battler to the animation row', async () => {
    const { root, setFields, updateModelValue } = mountEditor([frame(0)], { animation1Name: 'Attack1', animation1Hue: 0 });
    await flushAsync();

    const picker = root.querySelector<HTMLSelectElement>('[data-editor-target="battler"]');
    expect(picker).not.toBeNull();
    if (picker) changeInput(picker, 'Slime');
    await flushAsync();

    // The target is a local editor preview aid: it must never write to row context or modelValue.
    expect(setFields).not.toHaveBeenCalled();
    expect(updateModelValue).not.toHaveBeenCalled();
  });

  it('applies a target flash by tinting the battler with source-atop at the timing frame', async () => {
    const row = {
      animation1Name: 'Attack1',
      animation1Hue: 0,
      timings: [
        { frame: 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 1, flashColor: { red: 255, green: 0, blue: 0, alpha: 255 }, flashDuration: 5 }
      ]
    };
    const { root } = mountEditor([frame(0)], row);
    await flushAsync();
    const picker = root.querySelector<HTMLSelectElement>('[data-editor-target="battler"]');
    if (picker) changeInput(picker, 'Slime');
    await flushAsync();

    // On frame 0 the scope-1 flash is active: the widget tints the battler via a
    // source-atop fillRect. Record the composite op used at fill time.
    const ops: string[] = [];
    canvasContextStub.fillRect.mockImplementation(() => { ops.push(canvasContextStub.globalCompositeOperation); });
    canvasContextStub.fillRect.mockClear();
    // Force a redraw by re-selecting frame 0 (seek triggers draw()).
    root.querySelector<HTMLButtonElement>('.rmva-animation-editor__frame[data-frame="0"]')?.click();
    await nextTick();

    expect(canvasContextStub.fillRect).toHaveBeenCalled();
    expect(ops).toContain('source-atop');
  });

  it('hides the target battler while a scope-3 timing is active', async () => {
    const row = {
      animation1Name: 'Attack1',
      animation1Hue: 0,
      timings: [
        { frame: 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 3, flashColor: { red: 0, green: 0, blue: 0, alpha: 0 }, flashDuration: 5 }
      ]
    };
    const { root } = mountEditor([frame(0)], row);
    await flushAsync();
    const picker = root.querySelector<HTMLSelectElement>('[data-editor-target="battler"]');
    if (picker) changeInput(picker, 'Slime');
    await flushAsync();

    // With the battler loaded but hidden by scope-3, a redraw must NOT draw it.
    // Distinguish the battler draw from sheet draws: the battler is the 256x256
    // image; sheets are 960x192. Count battler-sized drawImage calls = 0.
    canvasContextStub.drawImage.mockClear();
    root.querySelector<HTMLButtonElement>('.rmva-animation-editor__frame[data-frame="0"]')?.click();
    await nextTick();

    const battlerDraws = canvasContextStub.drawImage.mock.calls.filter((call) => {
      const img = call[0] as { naturalWidth?: number };
      return img?.naturalWidth === 256;
    });
    expect(battlerDraws).toHaveLength(0);
  });

  it('tints a screen flash with source-atop so transparent areas stay transparent', async () => {
    const row = {
      animation1Name: 'Attack1',
      animation1Hue: 0,
      timings: [
        { frame: 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 2, flashColor: { red: 0, green: 0, blue: 255, alpha: 255 }, flashDuration: 5 }
      ]
    };
    const { root } = mountEditor([frame(0)], row);
    await flushAsync();

    // Record the composite op in effect at each fillRect. A scope-2 screen flash
    // must paint with 'source-atop' (clip to already-drawn pixels), NOT
    // 'source-over' (which would colour the transparent canvas background too).
    const ops: string[] = [];
    canvasContextStub.fillRect.mockImplementation(() => { ops.push(canvasContextStub.globalCompositeOperation); });
    canvasContextStub.fillRect.mockClear();
    root.querySelector<HTMLButtonElement>('.rmva-animation-editor__frame[data-frame="0"]')?.click();
    await nextTick();

    expect(canvasContextStub.fillRect).toHaveBeenCalled();
    expect(ops).toContain('source-atop');
    expect(ops).not.toContain('source-over');
  });
});
