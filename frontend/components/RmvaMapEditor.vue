<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, type CSSProperties } from 'vue';
import ZoomablePreview from '../../../components/shared/ZoomablePreview.vue';
import { useEditorApi, type MapEvent } from '../../../store/editorApi';
import { useProjectStore, type ToolType } from '../../../store/useProjectStore';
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

const rmvaLayers: RmvaLayer[] = [
  { id: 'z0', label: 'z0', apiLayer: 0 },
  { id: 'z1', label: 'z1', apiLayer: 1 },
  { id: 'z2', label: 'z2', apiLayer: 2 },
  { id: 'shadow', label: 'shadow', apiLayer: 3 }
];

/** The shadow layer (z3) stores raw 0..15 quarter-tile bitmasks, NOT tile graphics. */
const SHADOW_LAYER = 3;

const store = useProjectStore();
const api = useEditorApi();
const { sheetImages, tileSize, generation } = useRmvaSheets();

const canvasRef = shallowRef<HTMLCanvasElement | null>(null);
const isPainting = ref(false);
const eventPlacementMode = ref(false);
const rectStart = ref<GridCoords | null>(null);
const rectEnd = ref<GridCoords | null>(null);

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

/** Is a given layer the active paint target (auto highlights none of the manual layers). */
function isActiveLayer(layer: RmvaLayer): boolean {
  return !isAutoMode.value && selectedLayer.value.id === layer.id;
}

/** The only manually-selectable plane: shadow (a separate quarter-bit brush). The
 *  z0/z1/z2 graphics planes are placed automatically and are not user-selectable. */
const shadowLayers = computed(() => rmvaLayers.filter((layer) => layer.apiLayer === SHADOW_LAYER));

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
    set: (x, y, globalId) => api.setTile(mapId, x, y, layer, globalId)
  };
}

// Full rebuild (re-render every layer offscreen, then composite) only when the
// map, its tileset sheets, or the dimensions actually change — NOT on paint.
// deep:false: layer.data is markRaw so deep traversal can't see tiles anyway.
watch(
  () => [store.currentMapId, generation.value, mapWidth.value, mapHeight.value],
  () => rebuildAllLayers()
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
});
onUnmounted(() => {
  isPainting.value = false;
});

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

  for (const layer of rmvaLayers) {
    const lc = layerCanvases[layer.apiLayer];
    if (!lc) continue;
    const previousAlpha = ctx.globalAlpha;
    if (layer.id === 'shadow') ctx.globalAlpha = 0.6;
    ctx.drawImage(lc, 0, 0);
    ctx.globalAlpha = previousAlpha;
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

function selectLayer(layer: RmvaLayer): void {
  api.currentLayer.value = String(layer.apiLayer);
  eventPlacementMode.value = false;
  scheduleComposite();
}

/** Switch to VX Ace automatic placement (the default mode). */
function selectAutoMode(): void {
  api.currentLayer.value = AUTO_LAYER;
  eventPlacementMode.value = false;
  scheduleComposite();
}

/** Toggle event placement/selection mode (mutually exclusive with tile painting). */
function toggleEventMode(): void {
  eventPlacementMode.value = !eventPlacementMode.value;
  scheduleComposite();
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

  if (isShadowLayer.value) {
    const mapId = store.currentMapId;
    const layerIndex = selectedLayer.value.apiLayer;
    const dirty = new Map<number, LayerBounds>();
    for (const cell of cells) {
      // Shadow stores a 0..15 bitmask; the eraser (id 0) clears it. Any tile
      // selection on the shadow layer is treated as "set full shadow" (15) so a
      // globalId never leaks into the raw shadow table.
      const value = cell.globalId === 0 ? 0 : 15;
      api.setTile(mapId, cell.x, cell.y, layerIndex, value);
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
        api.setTile(mapId, cell.x, cell.y, w.z, w.globalId);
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
  applyCells(selectionCells(coords.x, coords.y, api.selectedTileId.value, selectedArea()));
}

function fillAt(coords: GridCoords): void {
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
  applyCells(rectangleCells(start.x, start.y, end.x, end.y, api.selectedTileId.value, selectedArea()));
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

  if (eventPlacementMode.value) {
    placeEvent(coords);
    return;
  }

  isPainting.value = true;

  if (currentTool.value === 'rectangle' && !isShadowLayer.value) {
    rectStart.value = coords;
    rectEnd.value = coords;
    scheduleComposite();
    return;
  }

  if (currentTool.value === 'fill') {
    fillAt(coords);
    isPainting.value = false;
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
  if (isPainting.value && currentTool.value === 'rectangle' && !isShadowLayer.value) {
    commitRectangle();
  }
  isPainting.value = false;
  rectStart.value = null;
  rectEnd.value = null;
  const canvas = canvasRef.value;
  if (canvas && event && canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function placeEvent(coords: GridCoords): void {
  const existing = mapEvents.value.find((event) => event.x === coords.x && event.y === coords.y);
  if (existing) {
    api.activeEventId.value = activeEventDocumentId(existing);
    return;
  }

  const event: MapEvent = {
    eventId: nextEventId(),
    x: coords.x,
    y: coords.y,
    triggerType: 'Action'
  };

  api.upsertEvent(store.currentMapId, event);
  api.activeEventId.value = event.eventId;
  scheduleComposite();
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
  api.activeEventId.value = activeEventDocumentId(event);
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
  <section
    class="rmva-map-editor"
    data-plugin-editor="map"
  >
    <header class="rmva-map-editor__toolbar">
      <div
        class="rmva-map-editor__group"
        aria-label="RMVA map layers"
      >
        <span class="rmva-map-editor__label">Mode</span>
        <button
          type="button"
          class="rmva-map-editor__button"
          :class="{ 'rmva-map-editor__button--active': isAutoMode && !eventPlacementMode }"
          data-layer-id="auto"
          title="Automatic — VX Ace picks the layer for each tile"
          @click="selectAutoMode"
        >
          Auto
        </button>
        <!-- VX Ace places tiles fully automatically; the z0/z1/z2 graphics planes
             are not user-selectable. Only the shadow plane is a separate brush. -->
        <button
          v-for="layer in shadowLayers"
          :key="layer.id"
          type="button"
          class="rmva-map-editor__button"
          :class="{ 'rmva-map-editor__button--active': isActiveLayer(layer) && !eventPlacementMode }"
          :data-layer-id="layer.id"
          :title="layer.label"
          @click="selectLayer(layer)"
        >
          {{ layer.label }}
        </button>
        <button
          type="button"
          class="rmva-map-editor__button"
          :class="{ 'rmva-map-editor__button--active': eventPlacementMode }"
          data-layer-id="events"
          data-testid="event-placement-toggle"
          title="Place / select events on the map"
          @click="toggleEventMode"
        >
          Events
        </button>
      </div>

      <div class="rmva-map-editor__group">
        <span class="rmva-map-editor__label">Tool</span>
        <strong class="rmva-map-editor__tile-id">{{ currentTool }}</strong>
      </div>

      <div class="rmva-map-editor__group">
        <span class="rmva-map-editor__label">Tool</span>
        <strong class="rmva-map-editor__tile-id">{{ currentTool }}</strong>
      </div>
    </header>

    <div class="rmva-map-editor__body">
      <ZoomablePreview
        class="rmva-map-editor__preview"
        zoom-mode="fit"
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
            @dragstart.prevent
          />

          <button
            v-for="event in mapEvents"
            :key="event.eventId"
            type="button"
            class="rmva-map-editor__event-marker"
            :class="{
              'rmva-map-editor__event-marker--active': isActiveEvent(event),
              'rmva-map-editor__event-marker--interactive': eventPlacementMode
            }"
            :style="markerStyle(event)"
            :data-event-id="event.eventId"
            :title="event.eventId"
            @pointerdown.stop
            @mousedown.stop
            @click.stop="selectEventMarker(event)"
          >
            ⚡
          </button>
        </div>
      </ZoomablePreview>
    </div>
  </section>
</template>

<style scoped>
.rmva-map-editor {
  --rmva-bg-primary: var(--bg-primary, #0d1117);
  --rmva-bg-secondary: var(--bg-secondary, #161b22);
  --rmva-bg-hover: var(--bg-hover, #30363d);
  --rmva-border: var(--border-color, #30363d);
  --rmva-text-primary: var(--text-primary, #e6edf3);
  --rmva-text-secondary: var(--text-secondary, #c9d1d9);
  --rmva-text-muted: var(--text-muted, #8b949e);
  --rmva-accent: var(--accent-primary, var(--accent-color, #58a6ff));
  --rmva-accent-strong: var(--accent-strong, #1f6feb);
  --rmva-space-xs: var(--space-xs, 4px);
  --rmva-space-sm: var(--space-sm, 8px);
  --rmva-space-md: var(--space-md, 12px);
  --rmva-space-lg: var(--space-lg, 16px);
  --rmva-radius-sm: var(--radius-sm, 6px);

  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  color: var(--rmva-text-primary);
  background:
    radial-gradient(circle at top left, rgba(88, 166, 255, 0.12), transparent 32%),
    var(--rmva-bg-primary);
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

.rmva-map-editor__label {
  color: var(--rmva-text-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.rmva-map-editor__button {
  padding: var(--rmva-space-sm) var(--rmva-space-md);
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--rmva-border);
  color: var(--rmva-text-secondary);
  background: var(--rmva-bg-secondary);
  border-radius: var(--rmva-radius-sm);
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
}

.rmva-map-editor__button:hover {
  color: var(--rmva-text-primary);
  background: var(--rmva-bg-hover);
  border-color: var(--rmva-accent);
}

.rmva-map-editor__button--active {
  color: #ffffff;
  background: linear-gradient(135deg, var(--rmva-accent-strong), var(--rmva-accent));
  border-color: var(--rmva-accent);
  box-shadow: 0 0 0 1px rgba(88, 166, 255, 0.18), 0 8px 18px rgba(31, 111, 235, 0.22);
}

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
  background: rgba(48, 54, 61, 0.45);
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
  background: rgba(248, 81, 73, 0.52);
  border: 2px solid #f85149;
  border-radius: var(--rmva-radius-sm);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2), 0 0 12px rgba(248, 81, 73, 0.4);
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
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.28), 0 0 16px rgba(242, 204, 96, 0.55);
}
</style>
