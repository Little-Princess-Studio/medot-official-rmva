import { enableAutoUnmount, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, ref, type Ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RmvaMapEditor from './RmvaMapEditor.vue';
import { useRmvaMapTools } from '../useRmvaMapTools';
import type { EditorApi, EditorLayer, MapEvent, ToolType } from '@core/store/editorApi';
import { useProjectStore } from '@core/store/useProjectStore';

enableAutoUnmount(afterEach);

const editorApiMocks = vi.hoisted(() => ({
  useEditorApi: vi.fn()
}));

const fsMocks = vi.hoisted(() => ({
  readAssetDirectory: vi.fn(),
  getFileUrl: vi.fn((path: string) => `asset://${path}`)
}));

vi.mock('@core/store/editorApi', () => ({
  useEditorApi: editorApiMocks.useEditorApi
}));

vi.mock('@core/services/fsSystem', () => ({
  readAssetDirectory: fsMocks.readAssetDirectory,
  getFileUrl: fsMocks.getFileUrl
}));

// Mock ZoomablePreview but faithfully reproduce the ONE behaviour that broke the
// brush: its viewport handles bubbled `pointerdown` and calls preventDefault()
// (panning). If the canvas does not stopPropagation, this handler runs — the
// regression test asserts it does NOT when painting starts on the canvas.
const panHandler = vi.hoisted(() => ({ onViewportPointerDown: vi.fn() }));
vi.mock('@core/components/shared/ZoomablePreview.vue', () => ({
  default: {
    name: 'ZoomablePreview',
    setup() {
      const onPointerDown = (event: PointerEvent): void => {
        panHandler.onViewportPointerDown(event);
        event.preventDefault();
      };
      return { onPointerDown };
    },
    template: '<div data-testid="zoomable-preview" @pointerdown="onPointerDown"><slot /></div>'
  }
}));

describe('RmvaMapEditor', () => {
  let currentLayer: Ref<string>;
  let currentTool: Ref<ToolType>;
  let selectedTileId: Ref<number>;
  let activeEventId: Ref<string | null>;
  let getTileMock: ReturnType<typeof vi.fn<EditorApi['getTile']>>;
  let setTileMock: ReturnType<typeof vi.fn<EditorApi['setTile']>>;
  let upsertEventMock: ReturnType<typeof vi.fn<EditorApi['upsertEvent']>>;
  let getEventMock: ReturnType<typeof vi.fn<EditorApi['getEvent']>>;
  let deleteEventMock: ReturnType<typeof vi.fn<EditorApi['deleteEvent']>>;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    fsMocks.readAssetDirectory.mockResolvedValue([]);

    const store = useProjectStore();
    store.currentMapId = 'map_001';
    store.project.assetConfig.globalTileSize = 32;
    store.project.maps.map_001 = {
      width: 3,
      height: 2,
      tileSize: 32,
      layers: [
        { name: 'z0', data: [[0, 0, 0], [0, 0, 0]] },
        { name: 'z1', data: [[0, 0, 0], [0, 0, 0]] },
        { name: 'z2', data: [[0, 0, 0], [0, 0, 0]] },
        { name: 'shadow', data: [[0, 0, 0], [0, 0, 0]] }
      ],
      events: {
        evt_existing: { eventId: 'evt_existing', x: 2, y: 1, triggerType: 'Action' }
      }
    };

    // Default to the object layer (z2): the seeded selection (raw tile 77, a
    // B-tile) is only valid on z2 under the VX Ace tile->layer rules, so the
    // paint-plumbing tests below paint on the correct layer for that tile.
    currentLayer = ref('2');
    currentTool = ref<ToolType>('pen');
    selectedTileId = ref(77);
    activeEventId = ref(null);

    getTileMock = vi.fn<EditorApi['getTile']>((mapId: string, x: number, y: number, layer: EditorLayer) => {
      const map = useProjectStore().project.maps[mapId];
      const index = typeof layer === 'number' ? layer : Number(layer);
      if (!Number.isInteger(index) || index < 0 || index >= map.layers.length) return 0;
      return map.layers[index].data[y]?.[x] ?? 0;
    });
    setTileMock = vi.fn<EditorApi['setTile']>((mapId, x, y, layer, value) => {
      const map = useProjectStore().project.maps[mapId];
      const grid = map.layers[Number(layer)]?.data;
      if (grid?.[y]?.[x] !== undefined) grid[y][x] = value;
    });
    upsertEventMock = vi.fn<EditorApi['upsertEvent']>((mapId, event) => {
      useProjectStore().project.maps[mapId].events[event.eventId] = event;
    });
    getEventMock = vi.fn<EditorApi['getEvent']>((mapId: string, eventId: string) => {
      return useProjectStore().project.maps[mapId]?.events[eventId];
    });
    deleteEventMock = vi.fn<EditorApi['deleteEvent']>();

    editorApiMocks.useEditorApi.mockReturnValue({
      currentLayer,
      currentTool,
      selectedTileId,
      activeEventId,
      getTile: getTileMock,
      setTile: setTileMock,
      getEvent: getEventMock,
      upsertEvent: upsertEventMock,
      deleteEvent: deleteEventMock
    });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCanvasContext());
    // jsdom lacks Pointer Capture; the editor calls these during paint gestures.
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
    HTMLCanvasElement.prototype.releasePointerCapture = vi.fn();
    HTMLCanvasElement.prototype.hasPointerCapture = vi.fn(() => false);
  });

  it('renders the plugin map host and paints a clicked cell through useEditorApi.setTile', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick();

    expect(editorApiMocks.useEditorApi).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-plugin-editor="map"]').exists()).toBe(true);

    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);
    const layerBeforePaint = cloneLayerData('map_001', 0);

    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });

    expect(setTileMock).toHaveBeenCalledWith('map_001', 1, 0, 2, 77);
    expect(useProjectStore().project.maps.map_001.layers[0].data).toEqual(layerBeforePaint);
  });
  it('paints and erases region IDs without changing shadow bits, with undo', async () => {
    const wrapper = mount(RmvaMapEditor); await nextTick();
    currentLayer.value = 'regions';
    const tools = useRmvaMapTools(); tools.regionId = 12;
    const store = useProjectStore(); store.project.maps.map_001.layers[3].data[0][1] = 5;
    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]'); setCanvasRect(canvas.element, 96, 64);
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });
    await canvas.trigger('pointerup', { pointerId: 1 });
    expect(store.project.maps.map_001.layers[3].data[0][1]).toBe((12 << 8) | 5);
    tools.regionId = 0;
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });
    await canvas.trigger('pointerup', { pointerId: 1 });
    expect(store.project.maps.map_001.layers[3].data[0][1]).toBe(5);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); await nextTick();
    expect(store.project.maps.map_001.layers[3].data[0][1]).toBe((12 << 8) | 5);
    wrapper.unmount();
  });

  it('paints despite the ZoomablePreview pan handler (stopPropagation prevents the pan)', async () => {
    panHandler.onViewportPointerDown.mockClear();
    const wrapper = mount(RmvaMapEditor);
    await nextTick();

    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);

    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });

    // The brush painted...
    expect(setTileMock).toHaveBeenCalledWith('map_001', 1, 0, 2, 77);
    // ...and the surrounding ZoomablePreview viewport never received the
    // pointerdown (canvas stopPropagation), so it could not start panning.
    expect(panHandler.onViewportPointerDown).not.toHaveBeenCalled();
  });

  it('routes painting to the shadow layer as a raw bitmask, never a globalId', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick();

    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);
    const layerBeforePaint = cloneLayerData('map_001', 0);

    currentLayer.value = '3';
    await nextTick();
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 72, clientY: 36 });

    expect(currentLayer.value).toBe('3');
    // Shadow stores a 0..15 quarter-tile bitmask; a tile selection becomes full
    // shadow (15) so a globalId never leaks into the raw shadow table.
    expect(setTileMock).toHaveBeenLastCalledWith('map_001', 2, 1, 3, 15);
    expect(useProjectStore().project.maps.map_001.layers[0].data).toEqual(layerBeforePaint);
  });
  it('keeps the region ID when painting and erasing shadows', async () => {
    const wrapper = mount(RmvaMapEditor); await nextTick();
    const store = useProjectStore(); store.project.maps.map_001.layers[3].data[0][1] = (23 << 8) | 3;
    currentLayer.value = '3';
    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]'); setCanvasRect(canvas.element, 96, 64);
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });
    await canvas.trigger('pointerup', { pointerId: 1 });
    expect(store.project.maps.map_001.layers[3].data[0][1]).toBe((23 << 8) | 15);
    selectedTileId.value = 0;
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 36, clientY: 12 });
    await canvas.trigger('pointerup', { pointerId: 1 });
    expect(store.project.maps.map_001.layers[3].data[0][1]).toBe(23 << 8);
    wrapper.unmount();
  });

  it('renders existing event markers and places new events through upsertEvent', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick();

    expect(wrapper.find('[data-event-id="evt_existing"]').exists()).toBe(true);

    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);

    currentLayer.value = 'events';
    await nextTick();
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 4, clientY: 36 });
    expect(upsertEventMock).not.toHaveBeenCalled();
    expect(activeEventId.value).toBeNull();
    await canvas.trigger('dblclick', { button: 0, clientX: 4, clientY: 36 });

    const expectedEvent: MapEvent = {
      eventId: 'rmva_event_002',
      x: 0,
      y: 1,
      triggerType: 'Action'
    };
    expect(upsertEventMock).toHaveBeenCalledWith('map_001', { ...expectedEvent, nativeEventId: 2 });
    expect(activeEventId.value).toBe('rmva_event_002');
  });

  it('rejects painting a B/C/D/E tile onto a lower autotile layer (z0)', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick();
    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);

    // Select the ground layer (z0). The seeded selection is a B-tile (raw 77),
    // which VX Ace stores only on z2 — painting it on z0 must be a no-op.
    currentLayer.value = '0';
    await nextTick();
    setTileMock.mockClear();
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 4, clientY: 4 });

    expect(setTileMock).not.toHaveBeenCalled();
  });

  it('auto mode routes a B/C/D/E tile to the object layer (z2) regardless of prior layer', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick(); // onMounted switches to auto mode
    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);

    expect(currentLayer.value).toBe('auto');
    setTileMock.mockClear();
    // Seeded selection is a B-tile (raw 77). In auto mode it must land on z2.
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 4, clientY: 4 });

    // B-tile onto an empty cell => single write on the object layer (z2).
    expect(setTileMock).toHaveBeenCalledWith('map_001', 0, 0, 2, 77);
    // It must NOT write to the ground/mask layers for a plain object placement.
    const wroteZ0 = setTileMock.mock.calls.some((c) => c[3] === 0);
    expect(wroteZ0).toBe(false);
  });

  it('auto mode routes an A2 ground autotile to z0 and clears the layers above', async () => {
    const wrapper = mount(RmvaMapEditor);
    await nextTick();
    const canvas = wrapper.find<HTMLCanvasElement>('[data-testid="rmva-map-canvas"]');
    setCanvasRect(canvas.element, 96, 64);
    const map = useProjectStore().project.maps.map_001;
    map.layers[1].data[0][0] = 5800032;
    map.layers[2].data[0][0] = 77;

    selectedTileId.value = 5800032; // rawTileIdToGlobalId(2816) = A2 autotile (ground kind 16)
    await nextTick();
    setTileMock.mockClear();
    await canvas.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 4, clientY: 4 });

    // Ground autotile clears the mask (z1) and object (z2) planes above it.
    expect(setTileMock).toHaveBeenCalledWith('map_001', 0, 0, 1, 0);
    expect(setTileMock).toHaveBeenCalledWith('map_001', 0, 0, 2, 0);
    // The autotile itself is written to z0 (via the stamper path) — at least one
    // z0 write with a non-zero value must occur.
    const wroteGroundTile = setTileMock.mock.calls.some((c) => c[3] === 0 && c[4] !== 0);
    expect(wroteGroundTile).toBe(true);
  });
});

function setCanvasRect(canvas: HTMLCanvasElement, width: number, height: number): void {
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height));
}

function cloneLayerData(mapId: string, layerIndex: number): number[][] {
  const layer = useProjectStore().project.maps[mapId].layers[layerIndex];
  return layer.data.map((row) => [...row]);
}

function makeCanvasContext(): CanvasRenderingContext2D {
  return {
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    stroke: vi.fn(),
    fillStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: ''
  } as unknown as CanvasRenderingContext2D;
}
