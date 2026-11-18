<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, type CSSProperties } from 'vue';
import ZoomablePreview from '@core/components/shared/ZoomablePreview.vue';
import RmvaMapEventGraphic from './RmvaMapEventGraphic.vue';
import RmvaMapProperties from './RmvaMapProperties.vue';
import { readRmvaState } from '../projectWorkflow';
import { pageGraph } from '../database/eventPage';
import type { JsonGraph } from '../eventCommands';
import { allocateEventId, eventIdMappingForMap } from '../eventIdentity';
import { normalizeRmvaMapProperties } from '../mapProperties';
import { resolveGraphicUrl } from '../graphicResolver';
import { useEditorApi, type MapEvent } from '@core/store/editorApi';
import { useProjectStore, type ToolType } from '@core/store/useProjectStore';
import {
  useMapHistory,
  snapshotMapEvent,
  captureEventDocuments,
  restoreEventDocuments,
  removeEventDocuments,
  type MapHistoryDirection,
  type MapHistoryOp
} from '@core/composables/useMapHistory';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { i18n } from '@core/i18n';
import { useRmvaMapTools } from '../useRmvaMapTools';
import { useRmvaSheets } from '../useRmvaSheets';
import { drawRmvaTile, globalIdToRmvaTileId } from '../rmvaAutotile';
import { canPaintTileOnLayer, autoPlaceTile, autoLayerForGlobalId, type AutoWrite } from '../rmvaTileCodec';
import { mapEventPageId, parseMapEventPageId } from '../database/eventConvert';
import {
  stampCells,
  selectionCells,
  rectangleCells,
  floodFillRegion,
  type TileGrid,
  type PaintCell,
  type TileArea
} from '../smartPaint';

type RmvaLayerId = 'z0' | 'z1' | 'z2' | 'shadow';

interface RmvaLayer {
  id: RmvaLayerId;
  label: string;
  apiLayer: number;
}

interface GridCoords {
  x: number;
  y: number;
}

interface EventDragState {
  eventId: string;
  origin: MapEvent;
  currentX: number;
  currentY: number;
  moved: boolean;
  pointerId: number;
}

const rmvaLayers: RmvaLayer[] = [
  { id: 'z0', label: 'z0', apiLayer: 0 },
  { id: 'z1', label: 'z1', apiLayer: 1 },
  { id: 'z2', label: 'z2', apiLayer: 2 },
  { id: 'shadow', label: 'shadow', apiLayer: 3 }
];

/** The shadow layer (z3) stores raw 0..15 quarter-tile bitmasks, NOT tile graphics. */
const SHADOW_LAYER = 3;

const store = useProjectStore();
const databaseStore = useDatabaseStore();
const mapTools = useRmvaMapTools();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const showMapProperties = ref(false);
const propertiesDialog = ref<HTMLDialogElement | null>(null);
function openMapProperties(): void { showMapProperties.value = true; propertiesDialog.value?.showModal(); }
function closeMapProperties(): void { showMapProperties.value = false; propertiesDialog.value?.close(); }
const playerStart = computed(() => {
  const system = databaseStore.getRow('system', '1');
  const mapId = currentMap.value?.formatData?.rmvaMapId ?? Number(store.currentMapId);
  if (!system || system.startMapId !== mapId) return null;
  const x = system.startX;
  const y = system.startY;
  if (typeof x !== 'number' || typeof y !== 'number' || x < 0 || y < 0 || x >= mapWidth.value || y >= mapHeight.value) return null;
  return { left: `${x * tileSize.value}px`, top: `${y * tileSize.value}px`, width: `${tileSize.value}px`, height: `${tileSize.value}px` };
});
const api = useEditorApi();
const { sheetImages, tileSize, generation } = useRmvaSheets();

const canvasRef = shallowRef<HTMLCanvasElement | null>(null);
const isPainting = ref(false);
const eventPlacementMode = computed(() => api.currentLayer.value === 'events');
const regionMode = computed(() => api.currentLayer.value === 'regions');
const rectStart = ref<GridCoords | null>(null);
const rectEnd = ref<GridCoords | null>(null);

// Events are selected by a single click and opened by a double click. Keep the
// selection local so selecting never opens the event editor modal.
const selectedEventId = ref<string | null>(null);
const isDraggingEvent = ref(false);
let eventDrag: EventDragState | null = null;
let tileGestureOpen = false;

const history = useMapHistory({ apply: applyHistoryOp });

// Per-layer offscreen canvases (one per RMVA layer). Tile graphics are rendered
// here ONCE; a paint re-renders only the changed region of the affected layer.
// The visible canvas then just blits these 4 layers — turning an O(W*H*4) full
// redraw on every paint into O(1) blits + an O(dirty-region) layer patch.
const layerCanvases: (HTMLCanvasElement | null)[] = [null, null, null, null];

const currentMap = computed(() => store.project.maps[store.currentMapId] ?? null);
const mapWidth = computed(() => currentMap.value?.width ?? 1);
const mapHeight = computed(() => currentMap.value?.height ?? 1);
const canvasWidth = computed(() => mapWidth.value * tileSize.value);
const canvasHeight = computed(() => mapHeight.value * tileSize.value);
const mapEvents = computed<MapEvent[]>(() => Object.values(currentMap.value?.events ?? {}));
const nativeMap = shallowRef<JsonGraph | null>(null);
const parallaxImage = shallowRef<HTMLImageElement | null>(null);
let parallaxGeneration = 0;
watch(() => [store.currentMapId, currentMap.value?.formatData?.rmvaProperties, store.project.rtpPath, store.resourceVersion], async () => {
  const token = ++parallaxGeneration;
  await nextTick();
  if (token !== parallaxGeneration) return;
  parallaxImage.value = null;
  const properties = normalizeRmvaMapProperties(currentMap.value?.formatData?.rmvaProperties);
  if (properties?.parallaxShow && properties.parallaxName) {
    const url = await resolveGraphicUrl(properties.parallaxName, 'Parallaxes', store.project.assetConfig.tilesetsDir, store.project.rtpPath);
    if (url && token === parallaxGeneration) {
      const image = new Image();
      image.onload = () => { if (token === parallaxGeneration) { parallaxImage.value = image; scheduleComposite(); } };
      image.src = url;
    }
  }
  scheduleComposite();
}, { deep: true, immediate: true });
function eventReservations(): Record<string, number> {
  const map = currentMap.value;
  if (!map) return {};
  const stored = map.formatData?.rmvaEventIds;
  const mapping: Record<string, number> = {};
  if (stored && typeof stored === 'object') {
    for (const [key, value] of Object.entries(stored)) {
      if (typeof value === 'number' && Number.isInteger(value) && value > 0) mapping[key] = value;
    }
  }
  for (const [key, event] of Object.entries(map.events ?? {})) {
    if ('nativeEventId' in event && typeof event.nativeEventId === 'number') mapping[key] = event.nativeEventId;
  }
  map.formatData = { ...map.formatData, rmvaEventIds: mapping };
  return mapping;
}
let nativeMapGeneration = 0;
watch(() => [store.project.projectPath, store.currentMapId], async () => {
  const token = ++nativeMapGeneration;
  nativeMap.value = null;
  if (!store.project.projectPath) return;
  try {
    const { state } = await readRmvaState(store.project.projectPath);
    const number = currentMap.value?.formatData?.rmvaMapId ?? store.currentMapId;
    if (token === nativeMapGeneration) {
      nativeMap.value = pageGraph(state.graphs[`Map${String(number).padStart(3, '0')}.rvdata2`]);
      Object.assign(eventReservations(), eventIdMappingForMap(state, store.currentMapId, number));
    }
  } catch (cause: unknown) { if (token === nativeMapGeneration) console.error('[RmvaMapEditor] Event graphics baseline:', cause); }
}, { immediate: true });
function nativeEventPage(event: MapEvent): JsonGraph | null {
  const root = nativeMap.value;
  const hash = root?.ivars?.['@events'];
  const entries = hash && typeof hash === 'object' && 'entries' in hash && Array.isArray(hash.entries) ? hash.entries : [];
  const pair = entries.find(entry => Array.isArray(entry) && Number(entry[0]) === Number(event.eventId));
  const object = Array.isArray(pair) ? pageGraph(pair[1], root) : null;
  const pages = object?.ivars?.['@pages'];
  const items = pages && typeof pages === 'object' && 'items' in pages && Array.isArray(pages.items) ? pages.items : [];
  const index = isActiveEvent(event) ? parseMapEventPageId(api.activeEventId.value ?? '')?.pageIndex ?? 0 : 0;
  return pageGraph(items[index], root);
}

// 'auto' = VX Ace automatic placement (default): the editor picks the z-plane
// per tile. The numeric values select a single manual layer (advanced/repair).
const AUTO_LAYER = 'auto';
const isAutoMode = computed(() => String(api.currentLayer.value) === AUTO_LAYER);

const selectedLayer = computed(() => {
  const current = String(api.currentLayer.value);
  return rmvaLayers.find((layer) => String(layer.apiLayer) === current) ?? rmvaLayers[0];
});
// In auto mode the shadow plane is never the paint target; only an explicit
// manual selection of the shadow layer enters the shadow-bitmask brush path.
const isShadowLayer = computed(() => !isAutoMode.value && selectedLayer.value.apiLayer === SHADOW_LAYER);
const currentTool = computed<ToolType>(() => store.currentTool);


/** Direct (non-reactive) access to a layer's tile-id matrix; markRaw so safe to read raw. */
function layerData(layer: number): number[][] | null {
  const map = currentMap.value;
  return map?.layers[layer]?.data ?? null;
}

/**
 * TileGrid adapter over the active map's current layer, bridging the smart-paint
 * engine to the editor API. Reads/writes go through `api.getTile`/`api.setTile`,
 * which mutate the markRaw'd layer arrays (no reactivity — we redraw manually).
 */
function layerGrid(layer: number): TileGrid {
  const mapId = store.currentMapId;
  return {
    width: mapWidth.value,
    height: mapHeight.value,
    get: (x, y) => api.getTile(mapId, x, y, layer),
    set: (x, y, globalId) => writeTile(mapId, x, y, layer, globalId)
  };
}

/**
 * Every tile/shadow write goes through here so the gesture history sees the
 * value before and after the write. No-op writes are not recorded.
 */
function writeTile(mapId: string, x: number, y: number, layer: number, value: number): void {
  const before = api.getTile(mapId, x, y, layer);
  if (before === value) return;
  api.setTile(mapId, x, y, layer, value);
  history.record({ kind: 'tile', mapId, layer, x, y, before, after: value });
}

/** Apply one recorded operation while undoing or redoing a gesture. */
async function applyHistoryOp(op: MapHistoryOp, direction: MapHistoryDirection): Promise<void> {
  if (op.kind === 'tile') {
    const value = direction === 'undo' ? op.before : op.after;
    api.setTile(op.mapId, op.x, op.y, op.layer, value);
    const layer = rmvaLayers[op.layer];
    if (layer) renderLayerRegion(layer, op.x - 1, op.y - 1, op.x + 2, op.y + 2);
    scheduleComposite();
    return;
  }

  const target = direction === 'undo' ? op.before : op.after;
  if (target === null) {
    api.deleteEvent(op.mapId, op.eventId);
    if (selectedEventId.value === op.eventId) selectedEventId.value = null;
    if (op.documents) await removeEventDocuments(op.documents);
  } else {
    const snapshot = snapshotMapEvent(target);
    if (snapshot) api.upsertEvent(op.mapId, snapshot);
    if (op.documents) await restoreEventDocuments(op.documents);
  }
  scheduleComposite();
}

// Full rebuild (re-render every layer offscreen, then composite) only when the
// map, its tileset sheets, or the dimensions actually change — NOT on paint.
// deep:false: layer.data is markRaw so deep traversal can't see tiles anyway.
watch(
  () => [store.currentMapId, generation.value, mapWidth.value, mapHeight.value],
  () => rebuildAllLayers()
);

watch(
  () => store.currentMapId,
  () => {
    history.clear();
    selectedEventId.value = null;
    eventDrag = null;
    isDraggingEvent.value = false;
  }
);

watch(
  () => [api.currentLayer.value, api.selectedTileId.value, api.activeEventId.value],
  () => scheduleComposite()
);

onMounted(() => {
  // VX Ace automatic placement is the default editing mode for RMVA maps; the
  // user can still switch to a manual layer or shadow from the toolbar.
  if (String(api.currentLayer.value) !== AUTO_LAYER) {
    api.currentLayer.value = AUTO_LAYER;
  }
  rebuildAllLayers();
  window.addEventListener('keydown', handleHistoryKeydown);
});
onUnmounted(() => {
  isPainting.value = false;
  window.removeEventListener('keydown', handleHistoryKeydown);
});

/**
 * Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) undo map gestures. The event editor owns
 * its own history while open, and form fields keep native text undo.
 */
function handleHistoryKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey) return;
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  const target = event.target;
  if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (document.querySelector('dialog[open]')) return;
  if (api.activeEventId.value !== null) return;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) void history.redo();
  else void history.undo();
}

// Single-inflight composite scheduler: collapses a burst of paint/move events
// into ONE blit per microtask tick (fixes N-redraws-per-drag).
let compositeScheduled = false;
function scheduleComposite(): void {
  if (compositeScheduled) return;
  compositeScheduled = true;
  void nextTick(() => {
    compositeScheduled = false;
    composite();
  });
}

/** Ensure the 4 offscreen layer canvases exist and match the current map size. */
function ensureLayerCanvases(): boolean {
  const w = canvasWidth.value;
  const h = canvasHeight.value;
  if (w <= 0 || h <= 0) return false;
  for (let i = 0; i < layerCanvases.length; i++) {
    let c = layerCanvases[i];
    if (!c) {
      c = document.createElement('canvas');
      layerCanvases[i] = c;
    }
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  }
  return true;
}

/** Re-render a rectangular cell region [x0,x1)×[y0,y1) of one layer's offscreen canvas. */
function renderLayerRegion(layer: RmvaLayer, x0: number, y0: number, x1: number, y1: number): void {
  const canvas = layerCanvases[layer.apiLayer];
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Disable bilinear smoothing: blitting 16px quarter-tile sub-rects from a
  // packed atlas samples neighbouring texels at the sub-rect edge when smoothing
  // is on, producing a 1px seam (most visible on the A1 top-left tile at sheet
  // origin). Must be (re)set here because it resets to true whenever the
  // canvas's width/height is reassigned (see ensureLayerCanvases).
  ctx.imageSmoothingEnabled = false;

  const size = tileSize.value;
  const w = mapWidth.value;
  const h = mapHeight.value;
  const cx0 = Math.max(0, x0);
  const cy0 = Math.max(0, y0);
  const cx1 = Math.min(w, x1);
  const cy1 = Math.min(h, y1);
  if (cx0 >= cx1 || cy0 >= cy1) return;

  // Clear just the dirty region, then repaint its cells.
  ctx.clearRect(cx0 * size, cy0 * size, (cx1 - cx0) * size, (cy1 - cy0) * size);

  const data = layerData(layer.apiLayer);
  if (!data) return;
  const sheets = sheetImages.value;
  const isShadow = layer.id === 'shadow';

  for (let y = cy0; y < cy1; y++) {
    const row = data[y];
    if (!row) continue;
    for (let x = cx0; x < cx1; x++) {
      const tileId = row[x] ?? 0;
      if (tileId <= 0) continue;
      const dx = x * size;
      const dy = y * size;
      if (isShadow) {
        drawShadowBits(ctx, tileId, dx, dy, size);
        continue;
      }
      const rmvaTileId = globalIdToRmvaTileId(tileId);
      if (rmvaTileId <= 0) continue;
      if (!drawRmvaTile(ctx, sheets, rmvaTileId, dx, dy, 0)) {
        ctx.fillStyle = tileFallbackColor(tileId);
        ctx.fillRect(dx, dy, size, size);
      }
    }
  }
}

/** Re-render every layer in full (offscreen) then composite. Used on map/sheet/size change. */
function rebuildAllLayers(): void {
  if (!ensureLayerCanvases()) return;
  const w = mapWidth.value;
  const h = mapHeight.value;
  for (const layer of rmvaLayers) {
    renderLayerRegion(layer, 0, 0, w, h);
  }
  scheduleComposite();
}

/** Blit the 4 cached layer canvases onto the visible canvas + overlays. O(1) in map size. */
function composite(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Keep nearest-neighbour when blitting the layer canvases (and under the
  // ZoomablePreview CSS upscale) so tile edges stay crisp and seam-free.
  ctx.imageSmoothingEnabled = false;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (parallaxImage.value) {
    const image = parallaxImage.value;
    const properties = normalizeRmvaMapProperties(currentMap.value?.formatData?.rmvaProperties);
    const width = properties?.parallaxLoopX ? canvas.width : image.naturalWidth;
    const height = properties?.parallaxLoopY ? canvas.height : image.naturalHeight;
    for (let y = 0; y < height; y += image.naturalHeight) {
      for (let x = 0; x < width; x += image.naturalWidth) ctx.drawImage(image, x, y);
    }
  }

  for (const layer of rmvaLayers) {
    const lc = layerCanvases[layer.apiLayer];
    if (!lc) continue;
    const previousAlpha = ctx.globalAlpha;
    if (layer.id === 'shadow') ctx.globalAlpha = 0.6;
    ctx.drawImage(lc, 0, 0);
    ctx.globalAlpha = previousAlpha;
  }

  if (regionMode.value) {
    const data = layerData(SHADOW_LAYER);
    const size = tileSize.value;
    ctx.font = `${Math.max(10, Math.floor(size / 3))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let y = 0; y < mapHeight.value; y++) for (let x = 0; x < mapWidth.value; x++) {
      const id = ((data?.[y]?.[x] ?? 0) >> 8) & 63;
      if (!id) continue;
      ctx.fillStyle = `hsla(${id * 47 % 360}, 65%, 30%, .75)`;
      ctx.fillRect(x * size, y * size, size, size);
      ctx.fillStyle = '#fff'; ctx.fillText(String(id), (x + .5) * size, (y + .5) * size);
    }
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
  drawRectanglePreview(ctx);
  drawGrid(ctx);
}

function getGridCoords(event: MouseEvent): GridCoords | null {
  const canvas = canvasRef.value;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = Math.floor(((event.clientX - rect.left) * scaleX) / tileSize.value);
  const y = Math.floor(((event.clientY - rect.top) * scaleY) / tileSize.value);
  if (x < 0 || x >= mapWidth.value || y < 0 || y >= mapHeight.value) return null;
  return { x, y };
}


function selectedArea(): TileArea | null {
  const area = store.selectedTileArea;
  if (!area || !Array.isArray(area.ids) || area.ids.length === 0) return null;
  return { width: area.width, height: area.height, ids: area.ids };
}

/** Per-layer dirty-region bounding boxes accumulated during a paint batch. */
interface LayerBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function trackBounds(map: Map<number, LayerBounds>, z: number, x: number, y: number): void {
  const b = map.get(z);
  if (!b) {
    map.set(z, { minX: x, minY: y, maxX: x, maxY: y });
    return;
  }
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
}

/** Re-render + composite every layer touched by a paint batch (dirty regions only). */
function refreshTouchedLayers(dirty: Map<number, LayerBounds>): void {
  if (dirty.size === 0) return;
  for (const [z, b] of dirty) {
    const layer = rmvaLayers[z];
    if (!layer) continue;
    // Expand by 1 cell: smart-autotiling reshapes painted cells' neighbours.
    renderLayerRegion(layer, b.minX - 1, b.minY - 1, b.maxX + 2, b.maxY + 2);
  }
  scheduleComposite();
}

/**
 * Apply a batch of cells. Three paths:
 *   - shadow (manual shadow layer): write raw 0/15 bitmask, no autotiling.
 *   - auto mode: VX Ace automatic placement — each cell is routed to the correct
 *     z-plane(s) via autoPlaceTile (multi-layer writes + clear-higher), then each
 *     touched graphics layer is reshaped independently.
 *   - manual single layer: paint only cells valid on the chosen layer.
 */
function applyCells(cells: readonly PaintCell[]): void {
  if (cells.length === 0) return;
  if (regionMode.value) {
    const dirty = new Map<number, LayerBounds>();
    for (const cell of cells) {
      const raw = api.getTile(store.currentMapId, cell.x, cell.y, SHADOW_LAYER);
      writeTile(store.currentMapId, cell.x, cell.y, SHADOW_LAYER, (raw & ~0x3f00) | (mapTools.regionId << 8));
      trackBounds(dirty, SHADOW_LAYER, cell.x, cell.y);
    }
    refreshTouchedLayers(dirty);
    return;
  }

  if (isShadowLayer.value) {
    const mapId = store.currentMapId;
    const layerIndex = selectedLayer.value.apiLayer;
    const dirty = new Map<number, LayerBounds>();
    for (const cell of cells) {
      // Shadow stores a 0..15 bitmask; the eraser (id 0) clears it. Any tile
      // selection on the shadow layer is treated as "set full shadow" (15) so a
      // globalId never leaks into the raw shadow table.
      const value = (api.getTile(mapId, cell.x, cell.y, layerIndex) & ~15) | (cell.globalId === 0 ? 0 : 15);
      writeTile(mapId, cell.x, cell.y, layerIndex, value);
      trackBounds(dirty, layerIndex, cell.x, cell.y);
    }
    refreshTouchedLayers(dirty);
    return;
  }

  if (isAutoMode.value) {
    applyCellsAuto(cells);
    return;
  }

  // Manual single-layer paint with the VX Ace fidelity guard.
  const layerIndex = selectedLayer.value.apiLayer;
  const allowed = cells.filter((cell) => canPaintTileOnLayer(cell.globalId, layerIndex));
  if (allowed.length === 0) return;
  const dirty = new Map<number, LayerBounds>();
  for (const cell of allowed) trackBounds(dirty, layerIndex, cell.x, cell.y);
  stampCells(layerGrid(layerIndex), allowed);
  refreshTouchedLayers(dirty);
}

/**
 * VX Ace automatic placement. Routes every brush cell through autoPlaceTile,
 * producing a set of per-layer writes (ground/mask/object) with the VX Ace
 * clear-higher + water-autofill + object push-down rules. Autotile cells are
 * collected per layer and run through the smart-autotile stamper (so they
 * reshape against same-kind neighbours); direct/clear writes go through setTile.
 */
function applyCellsAuto(cells: readonly PaintCell[]): void {
  const mapId = store.currentMapId;
  const read = (z: number, x: number, y: number): number => api.getTile(mapId, x, y, z);
  const dirty = new Map<number, LayerBounds>();
  // Autotile placements to stamp (so they reshape), bucketed by target layer.
  const stampByLayer = new Map<number, PaintCell[]>();

  for (const cell of cells) {
    const writes: AutoWrite[] = autoPlaceTile(cell.x, cell.y, cell.globalId, read);
    for (const w of writes) {
      if (w.globalId !== 0 && globalIdToRmvaTileId(w.globalId) >= 2048) {
        // Autotile: route through the stamper so it reshapes neighbours.
        const bucket = stampByLayer.get(w.z) ?? [];
        bucket.push({ x: cell.x, y: cell.y, globalId: w.globalId });
        stampByLayer.set(w.z, bucket);
      } else {
        // Normal tile or clear: write directly.
        writeTile(mapId, cell.x, cell.y, w.z, w.globalId);
      }
      trackBounds(dirty, w.z, cell.x, cell.y);
    }
  }

  for (const [z, bucket] of stampByLayer) {
    stampCells(layerGrid(z), bucket);
  }
  refreshTouchedLayers(dirty);
}

function paintAt(coords: GridCoords): void {
  if (regionMode.value) { applyCells([{ ...coords, globalId: mapTools.regionId }]); return; }
  applyCells(selectionCells(coords.x, coords.y, api.selectedTileId.value, selectedArea()));
}

function fillAt(coords: GridCoords): void {
  if (regionMode.value) {
    const grid: TileGrid = { width: mapWidth.value, height: mapHeight.value, get: (x, y) => (api.getTile(store.currentMapId, x, y, SHADOW_LAYER) >> 8) & 63, set: () => undefined };
    applyCells(floodFillRegion(grid, coords.x, coords.y).map(cell => ({ ...cell, globalId: mapTools.regionId })));
    return;
  }
  if (isShadowLayer.value) {
    applyCells([{ x: coords.x, y: coords.y, globalId: api.selectedTileId.value }]);
    return;
  }
  const id = api.selectedTileId.value;
  // The flood's connectivity is probed on the layer the tile naturally lives on:
  // its auto-routed plane in auto mode, or the chosen manual layer otherwise.
  const probeLayer = isAutoMode.value ? autoLayerForGlobalId(id) : selectedLayer.value.apiLayer;
  const region = floodFillRegion(layerGrid(probeLayer), coords.x, coords.y);
  applyCells(region.map((cell) => ({ x: cell.x, y: cell.y, globalId: id })));
}

function commitRectangle(): void {
  const start = rectStart.value;
  const end = rectEnd.value;
  if (!start || !end) return;
  applyCells(rectangleCells(start.x, start.y, end.x, end.y, regionMode.value ? mapTools.regionId : api.selectedTileId.value, regionMode.value ? null : selectedArea()));
}

function handleCanvasPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  const coords = getGridCoords(event);
  if (!coords) return;

  // Claim this gesture so the surrounding ZoomablePreview viewport does not
  // start panning (its pointerdown handler calls preventDefault, which would
  // otherwise swallow the canvas's compatibility mouse events).
  event.stopPropagation();
  event.preventDefault();
  const canvas = canvasRef.value;
  if (canvas) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // setPointerCapture can throw if the pointer is already released; ignore.
    }
  }

  if (mapTools.placePlayerStart) {
    const system = databaseStore.getRow('system', '1');
    if (!system) return;
    databaseStore.setRow('system', '1', {
      ...system,
      startMapId: currentMap.value?.formatData?.rmvaMapId ?? Number(store.currentMapId),
      startX: coords.x,
      startY: coords.y
    });
    return;
  }
  if (eventPlacementMode.value) {
    // Single click only selects an event; double click opens/creates one.
    const existing = eventAt(coords);
    selectedEventId.value = existing ? existing.eventId : null;
    return;
  }

  isPainting.value = true;
  tileGestureOpen = true;
  history.beginGesture(currentTool.value);

  if (currentTool.value === 'rectangle' && !isShadowLayer.value) {
    rectStart.value = coords;
    rectEnd.value = coords;
    scheduleComposite();
    return;
  }

  if (currentTool.value === 'fill') {
    fillAt(coords);
    isPainting.value = false;
    tileGestureOpen = false;
    history.commitGesture();
    return;
  }

  paintAt(coords);
}

function handleCanvasPointerMove(event: PointerEvent): void {
  if (!isPainting.value || eventPlacementMode.value) return;
  event.stopPropagation();
  const coords = getGridCoords(event);
  if (!coords) return;

  if (currentTool.value === 'rectangle' && !isShadowLayer.value) {
    rectEnd.value = coords;
    scheduleComposite();
    return;
  }

  if (currentTool.value === 'pen') {
    paintAt(coords);
  }
}

function stopPainting(event?: PointerEvent): void {
  if (eventDrag) {
    finishEventDrag();
    return;
  }
  if (isPainting.value && currentTool.value === 'rectangle' && !isShadowLayer.value) {
    commitRectangle();
  }
  isPainting.value = false;
  rectStart.value = null;
  rectEnd.value = null;
  if (tileGestureOpen) {
    tileGestureOpen = false;
    history.commitGesture();
  }
  const canvas = canvasRef.value;
  if (canvas && event && canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function eventAt(coords: GridCoords): MapEvent | undefined {
  return mapEvents.value.find((event) => event.x === coords.x && event.y === coords.y);
}

/** Start dragging an existing event marker (single click alone only selects). */
function startEventDrag(event: MapEvent, pointer: PointerEvent): void {
  if (pointer.button !== 0) return;
  pointer.stopPropagation();
  selectedEventId.value = event.eventId;
  isDraggingEvent.value = true;
  eventDrag = {
    eventId: event.eventId,
    origin: snapshotMapEvent(event) ?? event,
    currentX: event.x,
    currentY: event.y,
    moved: false,
    pointerId: pointer.pointerId
  };
  // Window listeners (not pointer capture) keep the marker's own click/dblclick
  // events intact: capturing on the canvas would retarget pointerup away from
  // the marker and swallow the double click that opens the event editor.
  window.addEventListener('pointermove', updateEventDrag);
  window.addEventListener('pointerup', finishEventDrag);
  window.addEventListener('pointercancel', finishEventDrag);
}

function updateEventDrag(pointer: PointerEvent): void {
  const drag = eventDrag;
  if (!drag || drag.pointerId !== pointer.pointerId) return;
  pointer.stopPropagation();
  const coords = getGridCoords(pointer);
  if (!coords) return;
  if (coords.x === drag.currentX && coords.y === drag.currentY) return;
  const event = currentMap.value?.events?.[drag.eventId];
  if (!event) return;
  drag.currentX = coords.x;
  drag.currentY = coords.y;
  drag.moved = true;
  api.upsertEvent(store.currentMapId, { ...event, x: coords.x, y: coords.y });
  scheduleComposite();
}

function finishEventDrag(): void {
  const drag = eventDrag;
  eventDrag = null;
  isDraggingEvent.value = false;
  window.removeEventListener('pointermove', updateEventDrag);
  window.removeEventListener('pointerup', finishEventDrag);
  window.removeEventListener('pointercancel', finishEventDrag);
  if (!drag) return;
  // A press without movement is a selection, not an undoable move.
  if (!drag.moved) return;
  const after = currentMap.value?.events?.[drag.eventId];
  if (!after) return;
  history.record({
    kind: 'event',
    mapId: store.currentMapId,
    eventId: drag.eventId,
    before: drag.origin,
    after: snapshotMapEvent(after)
  });
}

function placeEvent(coords: GridCoords): MapEvent | null {
  const existing = eventAt(coords);
  if (existing) {
    selectedEventId.value = existing.eventId;
    return existing;
  }

  const event: MapEvent = {
    eventId: nextEventId(),
    x: coords.x,
    y: coords.y,
    triggerType: 'Action'
  };
  const reservations = eventReservations();
  for (const key of Object.keys(currentMap.value?.events ?? {})) allocateEventId(reservations, key);
  const nativeEventId = allocateEventId(reservations, event.eventId);
  Object.assign(event, { nativeEventId });

  api.upsertEvent(store.currentMapId, event);
  history.record({
    kind: 'event',
    mapId: store.currentMapId,
    eventId: event.eventId,
    before: null,
    after: snapshotMapEvent(event)
  });
  selectedEventId.value = event.eventId;
  scheduleComposite();
  return event;
}

/** Delete the event under the pointer (right click), undoably. */
function deleteEventAt(coords: GridCoords): void {
  const event = eventAt(coords);
  if (!event) return;
  const remove = async (): Promise<void> => {
    const captured = await captureEventDocuments(event);
    api.deleteEvent(store.currentMapId, event.eventId);
    if (selectedEventId.value === event.eventId) selectedEventId.value = null;
    if (isActiveEvent(event)) api.activeEventId.value = null;
    history.record({
      kind: 'event',
      mapId: store.currentMapId,
      eventId: event.eventId,
      before: snapshotMapEvent(event),
      after: null,
      documents: captured
    });
    await removeEventDocuments(captured);
    scheduleComposite();
  };
  void remove();
}

/** Right click deletes the event under the cursor while in event mode. */
function handleCanvasContextMenu(event: MouseEvent): void {
  if (!eventPlacementMode.value) return;
  event.preventDefault();
  const coords = getGridCoords(event);
  if (!coords) return;
  deleteEventAt(coords);
}

/**
 * Double click opens an event, or creates one on an empty cell (VX Ace
 * behaviour). Single click only selects, so browsing never mutates the map.
 */
function handleCanvasDoubleClick(event: MouseEvent): void {
  if (!eventPlacementMode.value) return;
  const coords = getGridCoords(event);
  if (!coords) return;
  const existing = eventAt(coords);
  if (existing) {
    openEventMarker(existing);
    return;
  }
  const created = placeEvent(coords);
  if (created) openEventMarker(created);
}

/**
 * The event-editor document id to open for an event. Imported RMVA events carry
 * per-page documents (`map{mapId}-ev{eventId}-p{pageIndex}`), so open the first
 * page; the page-tab wrapper then lets the user switch pages. Freshly-created
 * events have no pages and are stored under their bare `eventId`.
 */
function activeEventDocumentId(event: MapEvent): string {
  const firstPage = event.pages?.[0];
  if (firstPage) return firstPage.documentId;
  if (event.pageCount !== undefined && event.pageCount > 0) {
    return mapEventPageId(store.currentMapId, event.eventId, 0);
  }
  return event.eventId;
}

function nextEventId(): string {
  const existingIds = new Set(mapEvents.value.map((event) => event.eventId));
  let index = mapEvents.value.length + 1;
  let candidate = `rmva_event_${String(index).padStart(3, '0')}`;
  while (existingIds.has(candidate)) {
    index += 1;
    candidate = `rmva_event_${String(index).padStart(3, '0')}`;
  }
  return candidate;
}

function drawShadowBits(ctx: CanvasRenderingContext2D, bits: number, dx: number, dy: number, size: number): void {
  if (bits <= 0) return;
  const half = size / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  if (bits & 1) ctx.fillRect(dx, dy, half, half);
  if (bits & 2) ctx.fillRect(dx + half, dy, half, half);
  if (bits & 4) ctx.fillRect(dx, dy + half, half, half);
  if (bits & 8) ctx.fillRect(dx + half, dy + half, half, half);
}

function drawRectanglePreview(ctx: CanvasRenderingContext2D): void {
  if (!isPainting.value || currentTool.value !== 'rectangle') return;
  const start = rectStart.value;
  const end = rectEnd.value;
  if (!start || !end) return;
  const size = tileSize.value;
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);
  ctx.fillStyle = 'rgba(88, 166, 255, 0.35)';
  ctx.strokeStyle = '#58a6ff';
  ctx.lineWidth = 1;
  const px = minX * size;
  const py = minY * size;
  const pw = (maxX - minX + 1) * size;
  const ph = (maxY - minY + 1) * size;
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
}

function drawGrid(ctx: CanvasRenderingContext2D): void {
  const size = tileSize.value;
  ctx.strokeStyle = 'rgba(139, 148, 158, 0.32)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= mapWidth.value; x += 1) {
    const px = x * size + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, canvasHeight.value);
    ctx.stroke();
  }
  for (let y = 0; y <= mapHeight.value; y += 1) {
    const py = y * size + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(canvasWidth.value, py);
    ctx.stroke();
  }
}

function tileFallbackColor(tileId: number): string {
  const hue = (tileId * 37) % 360;
  return `hsl(${hue} 56% 46%)`;
}

function markerStyle(event: MapEvent): CSSProperties {
  const size = tileSize.value;
  return {
    left: `${event.x * size}px`,
    top: `${event.y * size}px`,
    width: `${size}px`,
    height: `${size}px`
  };
}

function selectEventMarker(event: MapEvent): void {
  selectedEventId.value = event.eventId;
}

/** Double click opens the event editor; single click only selects. */
function openEventMarker(event: MapEvent): void {
  selectedEventId.value = event.eventId;
  api.activeEventId.value = activeEventDocumentId(event);
}

function isSelectedEvent(event: MapEvent): boolean {
  return selectedEventId.value === event.eventId;
}

function isActiveEvent(event: MapEvent): boolean {
  const active = api.activeEventId.value;
  if (active === null) return false;
  // `activeEventId` holds the per-page DOCUMENT id (e.g. `map1-ev1-p0`) for
  // imported events, or the bare id for freshly-created ones. Match either.
  const parsed = parseMapEventPageId(active);
  if (parsed !== null) return parsed.eventId === event.eventId;
  return active === event.eventId;
}
</script>

<template>
  <dialog
    ref="propertiesDialog"
    class="rmva-map-properties-dialog"
    :aria-label="chinese ? '地图属性' : 'Map properties'"
    @cancel.prevent="closeMapProperties"
  >
    <header>
      <h2>{{ chinese ? '地图属性' : 'Map properties' }}</h2><button
        type="button"
        @click="closeMapProperties"
      >
        {{ chinese ? '完成' : 'Done' }}
      </button>
    </header>
    <RmvaMapProperties
      v-if="showMapProperties"
      :map-key="store.currentMapId"
    />
  </dialog>
  <section
    class="rmva-map-editor"
    data-plugin-editor="map"
  >
    <button
      type="button"
      class="rmva-map-editor__button"
      @click="openMapProperties"
    >
      {{ chinese ? '地图属性' : 'Map properties' }}
    </button>
    <div class="rmva-map-editor__body">
      <ZoomablePreview
        class="rmva-map-editor__preview"
        zoom-mode="original"
        :initial-scale="1.25"
        :min-zoom="0.25"
        :max-zoom="6"
        :checkerboard="false"
        :center-when-small="true"
      >
        <div
          class="rmva-map-editor__stage"
          :style="{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }"
        >
          <canvas
            ref="canvasRef"
            class="rmva-map-editor__canvas"
            data-testid="rmva-map-canvas"
            :width="canvasWidth"
            :height="canvasHeight"
            @pointerdown="handleCanvasPointerDown"
            @pointermove="handleCanvasPointerMove"
            @pointerup="stopPainting"
            @pointercancel="stopPainting"
            @lostpointercapture="stopPainting"
            @dblclick="handleCanvasDoubleClick"
            @contextmenu="handleCanvasContextMenu"
            @dragstart.prevent
          />

          <div
            v-if="playerStart"
            class="rmva-map-editor__player-start"
            :style="playerStart"
            :title="chinese ? '玩家初始位置' : 'Player start position'"
            role="img"
            :aria-label="chinese ? '玩家初始位置' : 'Player start position'"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="7"
                r="3"
              />
              <path d="M6 21v-4a6 6 0 0 1 12 0v4M4 21h16" />
            </svg>
          </div>
          <button
            v-for="event in mapEvents"
            :key="event.eventId"
            type="button"
            class="rmva-map-editor__event-marker"
            :class="{
              'rmva-map-editor__event-marker--active': isActiveEvent(event) || isSelectedEvent(event),
              'rmva-map-editor__event-marker--interactive': eventPlacementMode,
              'rmva-map-editor__event-marker--dragging': isDraggingEvent && isSelectedEvent(event)
            }"
            :style="markerStyle(event)"
            :data-event-id="event.eventId"
            :title="event.eventId"
            @pointerdown.stop="startEventDrag(event, $event)"
            @mousedown.stop
            @click.stop="selectEventMarker(event)"
            @dblclick.stop="openEventMarker(event)"
          >
            <RmvaMapEventGraphic
              :native-page="nativeEventPage(event)"
              :document-id="isActiveEvent(event) && api.activeEventId.value ? api.activeEventId.value : activeEventDocumentId(event)"
              :size="tileSize - 4"
            />
          </button>
        </div>
      </ZoomablePreview>
    </div>
  </section>
</template>

<style scoped>
.rmva-map-properties-dialog { position: fixed; z-index: 1000; inset: 48px auto auto 50%; transform: translateX(-50%); width: min(840px, calc(100vw - 32px)); max-height: calc(100vh - 80px); overflow: auto; padding: 16px; box-sizing: border-box; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); }
.rmva-map-properties-dialog header { display: flex; justify-content: space-between; align-items: center; }
.rmva-map-properties-dialog h2 { margin: 0; font-size: 18px; }
.rmva-map-properties-dialog header button { padding: 6px 12px; background: var(--medot-raised, #21262d); border: 1px solid var(--medot-border-strong, #484f58); color: inherit; border-radius: var(--ui-radius, 0px); cursor: pointer; }
.rmva-map-editor {
  --rmva-bg-primary: var(--bg-primary, var(--medot-canvas, #0d1117));
  --rmva-bg-secondary: var(--bg-secondary, var(--medot-surface, #161b22));
  --rmva-bg-hover: var(--bg-hover, var(--medot-border, #30363d));
  --rmva-border: var(--border-color, var(--medot-border, #30363d));
  --rmva-text-primary: var(--text-primary, var(--medot-text-strong, #e6edf3));
  --rmva-text-secondary: var(--text-secondary, var(--medot-text, #c9d1d9));
  --rmva-text-muted: var(--text-muted, var(--medot-muted, #8b949e));
  --rmva-accent: var(--accent-primary, var(--accent-color, var(--medot-accent, #58a6ff)));
  --rmva-accent-strong: var(--accent-strong, var(--medot-accent-solid, #1f6feb));
  --rmva-space-xs: var(--space-xs, 4px);
  --rmva-space-sm: var(--space-sm, 8px);
  --rmva-space-md: var(--space-md, 12px);
  --rmva-space-lg: var(--space-lg, 16px);
  --rmva-radius-sm: var(--ui-radius, 0px);

  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  color: var(--rmva-text-primary);
  background: var(--rmva-bg-primary);
}

.rmva-map-editor__toolbar {
  display: flex;
  align-items: center;
  gap: var(--rmva-space-md);
  padding: var(--rmva-space-md) var(--rmva-space-lg);
  background: rgba(22, 27, 34, 0.92);
  border-bottom: 1px solid var(--rmva-border);
}

.rmva-map-editor__group {
  display: inline-flex;
  align-items: center;
  gap: var(--rmva-space-sm);
}

.rmva-map-editor__modes { gap: 2px; padding: 3px; border: 1px solid var(--rmva-border); border-radius: var(--ui-radius, 0px); background: var(--rmva-bg-primary); }
.rmva-map-editor__player-start { position: absolute; z-index: 2; box-sizing: border-box; display: flex; align-items: center; justify-content: center; pointer-events: none; color: #fff; border: 2px solid #60a5fa; background: rgba(37, 99, 235, 0.65); box-shadow: 0 0 0 1px var(--medot-canvas, #0d1117); }
.rmva-map-editor__player-start svg { width: 75%; height: 75%; fill: none; stroke: currentColor; stroke-width: 1.8; }

.rmva-map-editor__button {
  padding: var(--rmva-space-sm) var(--rmva-space-md);
  font-size: 12px;
  font-weight: 500;
  border: 1px solid transparent;
  color: var(--rmva-text-secondary);
  background: transparent;
  border-radius: var(--ui-radius, 0px);
  cursor: pointer;
  transition: background-color 0.1s, color 0.1s;
}

.rmva-map-editor__button:hover {
  color: var(--rmva-text-primary);
  background: var(--rmva-bg-hover);
  border-color: transparent;
}

.rmva-map-editor__button--active {
  color: #ffffff;
  background: var(--rmva-bg-hover);
  border-color: var(--rmva-border);
  box-shadow: none;
}
.rmva-map-editor__button:focus-visible { outline: 2px solid var(--rmva-accent); outline-offset: 1px; }

.rmva-map-editor__button--disabled,
.rmva-map-editor__button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  box-shadow: none;
}

.rmva-map-editor__tile-id {
  min-width: 48px;
  padding: var(--rmva-space-xs) var(--rmva-space-sm);
  color: var(--rmva-accent);
  background: rgb(var(--medot-border-rgb, 48 54 61) / 0.45);
  border: 1px dashed var(--rmva-border);
  border-radius: var(--rmva-radius-sm);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.rmva-map-editor__body {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
}

.rmva-map-editor__preview {
  flex: 1;
  min-width: 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
}

.rmva-map-editor__stage {
  position: relative;
  overflow: hidden;
  background: var(--rmva-bg-primary);
  box-shadow: inset 0 0 0 1px var(--rmva-border);
}

.rmva-map-editor__canvas {
  display: block;
  cursor: crosshair;
  image-rendering: pixelated;
  /* Required for reliable pointer-drag painting: stop the browser/scroll
     container from treating drags as pan/scroll gestures so pointermove keeps
     firing on the captured canvas. */
  touch-action: none;
}

.rmva-map-editor__event-marker {
  position: absolute;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  color: #ffffff;
  background: rgb(var(--medot-danger-rgb, 248 81 73) / 0.52);
  border: 2px solid var(--medot-danger, #f85149);
  border-radius: var(--rmva-radius-sm);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
  cursor: pointer;
  /* Let the brush paint the tiles beneath a marker; only intercept pointer input
     while placing/selecting events (see --interactive). */
  pointer-events: none;
}

.rmva-map-editor__event-marker--interactive {
  pointer-events: auto;
}

.rmva-map-editor__event-marker--active {
  background: rgba(255, 200, 87, 0.48);
  border-color: #f2cc60;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.28);
}
</style>
