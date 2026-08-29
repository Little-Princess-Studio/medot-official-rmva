import { createPinia, setActivePinia } from 'pinia';
import { computed, createApp, defineComponent, nextTick, provide, type App, type Component } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ROW_CONTEXT_KEY, type RowContext } from '../../../../schema/rowContext';
import type { FieldSchema } from '../../../../schema/types';
import { clearSchemaWidgets, getSchemaWidget } from '../../../../schema/widgetRegistry';
import { useProjectStore } from '../../../../store/useProjectStore';
import { ensureRmvaDatabaseWidgetsRegistered } from '../../database/registerRmvaWidgets';
import RmvaCharacterWidget from './RmvaCharacterWidget.vue';
import RmvaFaceWidget from './RmvaFaceWidget.vue';

const fsMocks = vi.hoisted(() => ({
  readDir: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  readDir: fsMocks.readDir,
  readFile: vi.fn(),
  writeFile: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (absPath: string) => `asset://localhost/${absPath}`
}));

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const makeField = (name: string, widget: string): FieldSchema => ({
  name,
  label: name,
  type: 'string',
  ui: { widget }
});

interface MountedWidget {
  root: HTMLElement;
  emitted: unknown[];
  setFields?: ReturnType<typeof vi.fn>;
}

const mountWidget = (component: Component, field: FieldSchema, modelValue: unknown): MountedWidget => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: component },
    setup() {
      const handleUpdate = (value: unknown) => {
        emitted.push(value);
      };

      return { field, modelValue, handleUpdate };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="handleUpdate" />'
  });

  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);

  return { root, emitted };
};

const mountWidgetWithContext = (
  component: Component,
  field: FieldSchema,
  modelValue: unknown,
  row: Record<string, unknown>
): MountedWidget => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const setFields = vi.fn();
  const setField = vi.fn();
  const Harness = defineComponent({
    components: { Widget: component },
    setup() {
      const context: RowContext = {
        row: computed(() => row),
        setField,
        setFields
      };
      provide(ROW_CONTEXT_KEY, context);
      const handleUpdate = (value: unknown) => {
        emitted.push(value);
      };

      return { field, modelValue, handleUpdate };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="handleUpdate" />'
  });

  const app = createApp(Harness);
  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);

  return { root, emitted, setFields };
};

const flushAsync = async (): Promise<void> => {
  for (let index = 0; index < 6; index += 1) {
    await Promise.resolve();
    await nextTick();
  }
};

const canvasContextStub = {
  clearRect: vi.fn(),
  strokeRect: vi.fn(),
  setLineDash: vi.fn(),
  drawImage: vi.fn(),
  fillRect: vi.fn(),
  strokeStyle: '',
  fillStyle: '',
  imageSmoothingEnabled: true
};

const seedProjectStore = (): void => {
  const store = useProjectStore();
  store.project.assetConfig.tilesetsDir = '/proj/Graphics';
  store.project.rtpPath = '/rtp';
};

const seedGraphicDirectories = (): void => {
  fsMocks.readDir.mockImplementation(async (dir: string) => {
    if (dir.includes('Faces')) {
      return [
        { name: 'Actor1.png', isFile: true },
        { name: 'People1.png', isFile: true }
      ];
    }
    if (dir.includes('Characters')) {
      return [
        { name: 'Actor1.png', isFile: true },
        { name: '$BigMonster1.png', isFile: true }
      ];
    }
    return [];
  });
};

class MockImage extends EventTarget {
  width = 384;
  height = 192;
  onload: ((this: MockImage, ev: Event) => unknown) | null = null;
  onerror: ((this: MockImage, ev: Event) => unknown) | null = null;
  private currentSrc = '';

  get src(): string {
    return this.currentSrc;
  }

  set src(value: string) {
    this.currentSrc = value;
    if (value.includes('Characters')) {
      this.width = value.includes('$BigMonster1') ? 192 : 384;
      this.height = value.includes('$BigMonster1') ? 256 : 256;
    } else {
      this.width = 384;
      this.height = 192;
    }
    queueMicrotask(() => {
      if (value.startsWith('asset://localhost/')) {
        this.onload?.call(this, new Event('load'));
      } else {
        this.onerror?.call(this, new Event('error'));
      }
    });
  }
}

let originalImage: typeof Image;
let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  setActivePinia(createPinia());
  clearSchemaWidgets();
  fsMocks.readDir.mockReset();
  canvasContextStub.clearRect.mockClear();
  canvasContextStub.strokeRect.mockClear();
  canvasContextStub.setLineDash.mockClear();
  canvasContextStub.drawImage.mockClear();
  canvasContextStub.fillRect.mockClear();
  seedProjectStore();
  seedGraphicDirectories();
  originalImage = window.Image;
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  window.Image = MockImage as unknown as typeof Image;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => canvasContextStub) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) {
    app.unmount();
  }

  for (const root of mountedRoots.splice(0)) {
    root.remove();
  }

  clearSchemaWidgets();
  vi.clearAllMocks();
  window.Image = originalImage;
  HTMLCanvasElement.prototype.getContext = originalGetContext;
});

describe('RMVA graphic pair database widgets', () => {
  it('RmvaFaceWidget reads faceIndex from row context and writes faceName + faceIndex atomically', async () => {
    const { root, emitted, setFields } = mountWidgetWithContext(
      RmvaFaceWidget,
      makeField('faceName', 'rmva.face'),
      'Actor1',
      { faceName: 'Actor1', faceIndex: 2 }
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('Actor1');
    expect(root.textContent ?? '').toContain('#2');
    expect(canvasContextStub.drawImage).toHaveBeenCalledWith(expect.any(MockImage), 192, 0, 96, 96, 0, 0, 72, 72);

    const trigger = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('face trigger missing');
    trigger.click();
    await flushAsync();

    const peopleOption = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-graphic-pair__sheet-option'))
      .find((button) => button.textContent?.includes('People1'));
    expect(peopleOption).toBeDefined();
    if (!peopleOption) throw new Error('People1 option missing');
    peopleOption.click();
    await flushAsync();

    const cell = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__cell[data-graphic-index="5"]');
    expect(cell).not.toBeNull();
    if (!cell) throw new Error('face cell 5 missing');
    cell.click();
    await nextTick();

    expect(setFields).toHaveBeenCalledWith({ faceName: 'People1', faceIndex: 5 });
    expect(emitted).toEqual([]);
  });

  it('RmvaCharacterWidget writes characterName + characterIndex and collapses single-character sheets to index 0', async () => {
    const { root, setFields } = mountWidgetWithContext(
      RmvaCharacterWidget,
      makeField('characterName', 'rmva.character'),
      'Actor1',
      { characterName: 'Actor1', characterIndex: 3 }
    );
    await flushAsync();

    const trigger = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('character trigger missing');
    trigger.click();
    await flushAsync();

    const singleSheet = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-graphic-pair__sheet-option'))
      .find((button) => button.textContent?.includes('$BigMonster1'));
    expect(singleSheet).toBeDefined();
    if (!singleSheet) throw new Error('$BigMonster1 option missing');
    singleSheet.click();
    await flushAsync();

    const cells = root.querySelectorAll<HTMLButtonElement>('.rmva-graphic-pair__cell');
    expect(cells).toHaveLength(1);
    cells[0]?.click();
    await nextTick();

    expect(setFields).toHaveBeenCalledWith({ characterName: '$BigMonster1', characterIndex: 0 });
  });

  it('RmvaFaceWidget degrades standalone by emitting only its own name value', async () => {
    const { root, emitted } = mountWidget(
      RmvaFaceWidget,
      makeField('faceName', 'rmva.face'),
      'Actor1'
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('Actor1');
    const trigger = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('standalone face trigger missing');
    trigger.click();
    await flushAsync();

    const option = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-graphic-pair__sheet-option'))
      .find((button) => button.textContent?.includes('People1'));
    expect(option).toBeDefined();
    if (!option) throw new Error('People1 option missing');
    option.click();
    await flushAsync();

    const cell = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__cell[data-graphic-index="1"]');
    expect(cell).not.toBeNull();
    if (!cell) throw new Error('face cell 1 missing');
    cell.click();
    await nextTick();

    expect(emitted).toEqual(['People1']);
  });

  it('RmvaCharacterWidget degrades standalone by emitting only its own name value', async () => {
    const { root, emitted } = mountWidget(
      RmvaCharacterWidget,
      makeField('characterName', 'rmva.character'),
      'Actor1'
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('Actor1');
    const trigger = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('standalone character trigger missing');
    trigger.click();
    await flushAsync();

    const option = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-graphic-pair__sheet-option'))
      .find((button) => button.textContent?.includes('$BigMonster1'));
    expect(option).toBeDefined();
    if (!option) throw new Error('$BigMonster1 option missing');
    option.click();
    await flushAsync();

    const cell = root.querySelector<HTMLButtonElement>('.rmva-graphic-pair__cell[data-graphic-index="0"]');
    expect(cell).not.toBeNull();
    if (!cell) throw new Error('character cell 0 missing');
    cell.click();
    await nextTick();

    expect(emitted).toEqual(['$BigMonster1']);
  });

  it('RmvaFaceWidget opens the full-size sheet preview on right-click', async () => {
    const { root } = mountWidgetWithContext(
      RmvaFaceWidget,
      makeField('faceName', 'rmva.face'),
      'Actor1',
      { faceName: 'Actor1', faceIndex: 0 }
    );
    await flushAsync();

    const previewSpan = root.querySelector<HTMLElement>('.rmva-graphic-pair__preview');
    expect(previewSpan).not.toBeNull();
    if (!previewSpan) throw new Error('face preview missing');
    previewSpan.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage).not.toBeNull();
    expect(modalImage?.src).toContain('Actor1.png');
  });

  it('RmvaCharacterWidget opens the full-size sheet preview on right-click', async () => {
    const { root } = mountWidgetWithContext(
      RmvaCharacterWidget,
      makeField('characterName', 'rmva.character'),
      'Actor1',
      { characterName: 'Actor1', characterIndex: 0 }
    );
    await flushAsync();

    const previewSpan = root.querySelector<HTMLElement>('.rmva-graphic-pair__preview');
    expect(previewSpan).not.toBeNull();
    if (!previewSpan) throw new Error('character preview missing');
    previewSpan.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage).not.toBeNull();
    expect(modalImage?.src).toContain('Actor1.png');
  });
});

describe('RMVA graphic pair widget registration', () => {
  it('ensureRmvaDatabaseWidgetsRegistered registers face and character widget names', () => {
    ensureRmvaDatabaseWidgetsRegistered();

    expect(getSchemaWidget('rmva.face')).toBeDefined();
    expect(getSchemaWidget('rmva.character')).toBeDefined();
  });
});
