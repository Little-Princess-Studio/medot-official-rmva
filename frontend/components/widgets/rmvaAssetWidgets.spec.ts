import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';

import type { FieldSchema } from '../../../../schema/types';
import { clearSchemaWidgets, getSchemaWidget } from '../../../../schema/widgetRegistry';
import { useProjectStore } from '../../../../store/useProjectStore';
import { ensureRmvaDatabaseWidgetsRegistered } from '../../database/registerRmvaWidgets';
import RmvaAnimationWidget from './RmvaAnimationWidget.vue';
import RmvaBattlerWidget from './RmvaBattlerWidget.vue';
import RmvaIconWidget, { getIconPopoverPlacement } from './RmvaIconWidget.vue';
import RmvaTilesetPreviewWidget from './RmvaTilesetPreviewWidget.vue';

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

const makeField = (name: string, type: FieldSchema['type'], widget: string): FieldSchema => ({
  name,
  label: name,
  type,
  ui: { widget }
});

const mountWidget = (component: Component, field: FieldSchema, modelValue: unknown) => {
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

const flushAsync = async (): Promise<void> => {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
    await nextTick();
  }
};

const canvasContextStub = {
  clearRect: vi.fn(),
  strokeRect: vi.fn(),
  setLineDash: vi.fn(),
  drawImage: vi.fn(),
  strokeStyle: '',
  imageSmoothingEnabled: true
};

const seedProjectStore = (): void => {
  const store = useProjectStore();
  store.project.assetConfig.tilesetsDir = '/proj/Graphics';
  store.project.rtpPath = '/rtp';
};

const seedGraphicDirectories = (): void => {
  fsMocks.readDir.mockImplementation(async (dir: string) => {
    if (dir.includes('Tilesets')) {
      return [
        { name: 'World_A1.png', isFile: true },
        { name: 'World_A2.png', isFile: true },
        { name: 'Dungeon_B.png', isFile: true }
      ];
    }
    if (dir.includes('Animations')) {
      return [
        { name: 'Explosion1.png', isFile: true },
        { name: 'Sparkle.png', isFile: true }
      ];
    }
    if (dir.includes('Battlers')) {
      return [
        { name: 'Angel.png', isFile: true },
        { name: 'Bat.png', isFile: true }
      ];
    }
    return [];
  });
};

class MockImage extends EventTarget {
  width = 384;
  height = 72;
  onload: ((this: MockImage, ev: Event) => unknown) | null = null;
  onerror: ((this: MockImage, ev: Event) => unknown) | null = null;
  private currentSrc = '';

  get src(): string {
    return this.currentSrc;
  }

  set src(value: string) {
    this.currentSrc = value;
    queueMicrotask(() => {
      if (value.includes('IconSet.png') || value.startsWith('asset://localhost/')) {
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

describe('RMVA asset database widgets', () => {
  it('RmvaIconWidget renders the index trigger and emits a selected icon number', async () => {
    const { root, emitted } = mountWidget(
      RmvaIconWidget,
      makeField('iconIndex', 'number', 'rmva.icon'),
      '5'
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('#5');
    const trigger = root.querySelector<HTMLButtonElement>('.rmva-icon-widget__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('icon trigger missing');

    trigger.click();
    await flushAsync();

    const cells = root.querySelectorAll<HTMLButtonElement>('.rmva-icon-widget__cell');
    expect(cells.length).toBeGreaterThan(10);

    const targetCell = Array.from(cells).find((cell) => cell.dataset.iconIndex === '7');
    expect(targetCell).toBeDefined();
    if (!targetCell) throw new Error('icon cell 7 missing');
    targetCell.click();
    await nextTick();

    expect(emitted).toEqual([7]);
  });

  it('RmvaIconWidget opens the full-size IconSet preview on preview right-click', async () => {
    const { root } = mountWidget(RmvaIconWidget, makeField('iconIndex', 'number', 'rmva.icon'), '5');
    await flushAsync();

    const previewSpan = root.querySelector<HTMLElement>('.rmva-icon-widget__preview');
    expect(previewSpan).not.toBeNull();
    if (!previewSpan) throw new Error('icon preview span missing');
    previewSpan.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage).not.toBeNull();
    expect(modalImage?.src).toContain('IconSet.png');
  });

  it('RmvaTilesetPreviewWidget opens the full-size sheet preview on thumb right-click', async () => {
    const { root } = mountWidget(
      RmvaTilesetPreviewWidget,
      makeField('tilesetNames', 'array', 'rmva.tilesetNames'),
      ['World_A1', '', '', '', '', '', '', '', '']
    );
    await flushAsync();

    const thumb = root.querySelector<HTMLElement>('.rmva-tileset-preview__thumb');
    expect(thumb).not.toBeNull();
    if (!thumb) throw new Error('tileset thumb missing');
    thumb.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage).not.toBeNull();
    expect(modalImage?.src).toContain('World_A1.png');
  });

  it('RmvaIconWidget opens the icon picker upward when viewport space below is constrained', () => {
    const placement = getIconPopoverPlacement({
      triggerTop: 420,
      triggerBottom: 464,
      triggerLeft: 24,
      popoverWidth: 430,
      popoverHeight: 360,
      viewportWidth: 960,
      viewportHeight: 500,
      maxHeight: 360,
      gap: 8,
      padding: 12
    });

    expect(placement.opensUp).toBe(true);
    expect(placement.maxHeight).toBe(360);
  });

  it('RmvaTilesetPreviewWidget renders nine labeled slots and emits a fixed-length replacement array', async () => {
    const initial = ['World_A1', '', '', '', '', '', '', '', ''];
    const { root, emitted } = mountWidget(
      RmvaTilesetPreviewWidget,
      makeField('tilesetNames', 'array', 'rmva.tilesetNames'),
      initial
    );
    await flushAsync();

    for (const label of ['A1', 'A2', 'A3', 'A4', 'A5', 'B', 'C', 'D', 'E']) {
      expect(root.textContent ?? '').toContain(label);
    }

    const slot = root.querySelector<HTMLButtonElement>('.rmva-tileset-preview__slot[data-slot="1"]');
    expect(slot).not.toBeNull();
    if (!slot) throw new Error('tileset slot 1 missing');
    slot.click();
    await flushAsync();

    const option = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-tileset-preview__picker-option'))
      .find((button) => button.textContent?.includes('Dungeon_B'));
    expect(option).toBeDefined();
    if (!option) throw new Error('Dungeon_B option missing');
    option.click();
    await nextTick();

    expect(emitted).toHaveLength(1);
    const nextValue = emitted[0];
    expect(Array.isArray(nextValue)).toBe(true);
    if (!Array.isArray(nextValue)) throw new Error('tileset emit was not an array');
    expect(nextValue).toHaveLength(9);
    expect(nextValue[0]).toBe('World_A1');
    expect(nextValue[1]).toBe('Dungeon_B');
  });

  it('RmvaAnimationWidget renders the basename and emits a chosen animation string', async () => {
    const { root, emitted } = mountWidget(
      RmvaAnimationWidget,
      makeField('animation1Name', 'string', 'rmva.animationName'),
      'Explosion1'
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('Explosion1');
    const trigger = root.querySelector<HTMLButtonElement>('.rmva-animation-widget__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('animation trigger missing');
    trigger.click();
    await flushAsync();

    const option = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-animation-widget__picker-option'))
      .find((button) => button.textContent?.includes('Sparkle'));
    expect(option).toBeDefined();
    if (!option) throw new Error('Sparkle option missing');
    option.click();
    await nextTick();

    expect(emitted).toEqual(['Sparkle']);
  });

  it('RmvaAnimationWidget opens and closes the full-size sheet modal from preview right-click', async () => {
    const { root } = mountWidget(
      RmvaAnimationWidget,
      makeField('animation1Name', 'string', 'rmva.animationName'),
      'Explosion1'
    );
    await flushAsync();

    const preview = root.querySelector<HTMLElement>('.rmva-animation-widget__preview');
    expect(preview).not.toBeNull();
    if (!preview) throw new Error('animation preview missing');
    preview.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modal = root.querySelector<HTMLElement>('.rmva-image-preview-modal');
    expect(modal).not.toBeNull();
    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage?.src).toContain('Explosion1.png');
    if (!modal) throw new Error('animation modal missing');

    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();

    expect(root.querySelector('.rmva-image-preview-modal')).toBeNull();
  });

  it('RmvaBattlerWidget renders the battler name and emits a chosen battler string', async () => {
    const { root, emitted } = mountWidget(
      RmvaBattlerWidget,
      makeField('battlerName', 'string', 'rmva.battler'),
      'Angel'
    );
    await flushAsync();

    expect(root.textContent ?? '').toContain('Angel');
    const trigger = root.querySelector<HTMLButtonElement>('.rmva-battler-widget__trigger');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error('battler trigger missing');
    trigger.click();
    await flushAsync();

    const option = Array.from(root.querySelectorAll<HTMLButtonElement>('.rmva-battler-widget__picker-option'))
      .find((button) => button.textContent?.includes('Bat'));
    expect(option).toBeDefined();
    if (!option) throw new Error('Bat option missing');
    option.click();
    await nextTick();

    expect(emitted).toEqual(['Bat']);
  });

  it('RmvaBattlerWidget opens the full-size modal from preview right-click', async () => {
    const { root } = mountWidget(
      RmvaBattlerWidget,
      makeField('battlerName', 'string', 'rmva.battler'),
      'Angel'
    );
    await flushAsync();

    const preview = root.querySelector<HTMLElement>('.rmva-battler-widget__preview');
    expect(preview).not.toBeNull();
    if (!preview) throw new Error('battler preview missing');
    preview.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await flushAsync();

    const modal = root.querySelector<HTMLElement>('.rmva-image-preview-modal');
    expect(modal).not.toBeNull();
    const modalImage = root.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(modalImage?.src).toContain('Angel.png');
  });
});

describe('RMVA asset widget registration', () => {
  it('ensureRmvaDatabaseWidgetsRegistered registers the asset widget names', () => {
    ensureRmvaDatabaseWidgetsRegistered();

    expect(getSchemaWidget('rmva.icon')).toBeDefined();
    expect(getSchemaWidget('rmva.tilesetNames')).toBeDefined();
    expect(getSchemaWidget('rmva.animationName')).toBeDefined();
    expect(getSchemaWidget('rmva.battler')).toBeDefined();
  });
});
