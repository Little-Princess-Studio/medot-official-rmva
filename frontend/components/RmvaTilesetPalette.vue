<script setup lang="ts">
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { i18n } from '@core/i18n';
import { useRmvaMapTools } from '../useRmvaMapTools';
import { useRmvaSheets } from '../useRmvaSheets';
import { drawRmvaTile } from '../rmvaAutotile';
import {
  PALETTE_SHEETS,
  AUTOTILE_SWATCH_COLS,
  autotileKindsForSheet,
  autotileSwatchGlobalId,
  buildNormalSheetCellIndex,
  normalSheetCellToRawTileId,
  normalTileGlobalId,
  type PaletteSheetDef
} from '../rmvaTileCodec';
import { TILE_ID_A1 } from '../rmvaAutotile';

const store = useProjectStore();
const mapTools = useRmvaMapTools();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const modes = computed(() => [
  { id: 'auto', label: chinese.value ? '图块' : 'Tiles' },
  { id: '3', label: chinese.value ? '阴影' : 'Shadows' },
  { id: 'regions', label: chinese.value ? '区域' : 'Regions' },
  { id: 'events', label: chinese.value ? '事件' : 'Events' }
]);

function selectMode(id: string): void {
  store.currentLayer = id;
  mapTools.placePlayerStart = false;
}
const { sheetImages, tileSize, tilesetId, generation } = useRmvaSheets();

const activeSlot = ref(0);
const autotileCanvas = ref<HTMLCanvasElement | null>(null);
const normalCanvas = ref<HTMLCanvasElement | null>(null);

/** Only the sheets that actually resolved to an image become selectable tabs. */
const availableSheets = computed<PaletteSheetDef[]>(() =>
  PALETTE_SHEETS.filter((sheet) => sheetImages.value[sheet.slot] !== undefined)
);

const activeSheet = computed<PaletteSheetDef | null>(
  () => PALETTE_SHEETS.find((sheet) => sheet.slot === activeSlot.value) ?? null
);

const activeImage = computed(() => sheetImages.value[activeSlot.value]);

/** Kinds available on the active autotile sheet (A1-A4), laid out 8 across. */
const activeKinds = computed<number[]>(() => {
  if (!activeSheet.value || activeSheet.value.kind !== 'autotile') return [];
  return autotileKindsForSheet(activeSlot.value);
});

const autotileGridCols = AUTOTILE_SWATCH_COLS;
const autotileGridRows = computed(() => Math.ceil(activeKinds.value.length / autotileGridCols));

/** Forward-mapped cell index for the active normal sheet (A5/B-E). */
const normalCellIndex = computed(() =>
  activeSheet.value?.kind === 'normal' ? buildNormalSheetCellIndex(activeSlot.value) : new Map<string, number>()
);

const normalCols = computed(() => {
  const img = activeImage.value;
  return img ? Math.max(1, Math.floor(img.width / tileSize.value)) : 1;
});
const normalRows = computed(() => {
  const img = activeImage.value;
  return img ? Math.max(1, Math.floor(img.height / tileSize.value)) : 1;
});

// Keep the active slot on a sheet that exists; default to the first available.
watch(
  availableSheets,
  (sheets) => {
    if (sheets.length === 0) return;
    if (!sheets.some((sheet) => sheet.slot === activeSlot.value)) {
      activeSlot.value = sheets[0].slot;
    }
  },
  { immediate: true }
);

// Clear the selection when the map or its tileset changes — a selectedTileId is
// tied to the current tileset's sheets (Oracle hazard E).
watch(
  () => [store.currentMapId, tilesetId.value],
  () => {
    store.selectedTileId = 0;
    store.selectedTileArea = null;
  }
);

// Redraw the active sheet's swatches whenever the sheet, images, or size change.
watch(
  [activeSlot, generation, tileSize, () => activeKinds.value.length],
  () => {
    void nextTick(() => drawActiveSheet());
  },
  { immediate: true }
);

function drawActiveSheet(): void {
  if (activeSheet.value?.kind === 'autotile') {
    drawAutotileSwatches();
  } else {
    drawNormalSheet();
  }
}

function drawAutotileSwatches(): void {
  const canvas = autotileCanvas.value;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false; // crisp quarter-tile blits, no edge seam
  const size = tileSize.value;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  activeKinds.value.forEach((kind, i) => {
    const col = i % autotileGridCols;
    const row = Math.floor(i / autotileGridCols);
    // Representative shape 0 (fully-connected interior) for the kind's swatch.
    const rawTileId = TILE_ID_A1 + kind * 48 + 0;
    drawRmvaTile(ctx, sheetImages.value, rawTileId, col * size, row * size, 0);
  });
}

function drawNormalSheet(): void {
  const canvas = normalCanvas.value;
  const img = activeImage.value;
  if (!canvas || !img) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
}

interface SelectionBox {
  left: number;
  top: number;
  width: number;
  height: number;
}
const selectionBox = ref<SelectionBox | null>(null);
let selectionStart: { col: number; row: number } | null = null;
let selectionPointer: number | null = null;

function cellFromEvent(event: MouseEvent, cols: number, rows: number): { col: number; row: number } | null {
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement)) return null;
  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const col = Math.floor(((event.clientX - rect.left) / rect.width) * cols);
  const row = Math.floor(((event.clientY - rect.top) / rect.height) * rows);
  if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
  return { col, row };
}

function selectAutotile(event: MouseEvent): void {
  mapTools.placePlayerStart = false;
  const cell = cellFromEvent(event, autotileGridCols, autotileGridRows.value);
  if (!cell) return;
  const i = cell.row * autotileGridCols + cell.col;
  const kind = activeKinds.value[i];
  if (kind === undefined) return;
  store.selectedTileArea = null;
  store.selectedTileId = autotileSwatchGlobalId(kind);
  setSelectionBox(cell.col, cell.row);
}

function selectNormal(event: PointerEvent): void {
  if (event.button !== 0) return;
  mapTools.placePlayerStart = false;
  const cell = cellFromEvent(event, normalCols.value, normalRows.value);
  if (!cell) return;
  const raw = normalSheetCellToRawTileId(normalCellIndex.value, cell.col, cell.row);
  if (raw === null) return;
  store.selectedTileArea = null;
  store.selectedTileId = normalTileGlobalId(raw);
  setSelectionBox(cell.col, cell.row);
  if (store.currentTool === 'rectangle' && event.currentTarget instanceof HTMLElement) {
    selectionStart = cell;
    selectionPointer = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
}

function updateNormalSelection(event: PointerEvent): void {
  if (!selectionStart || selectionPointer !== event.pointerId) return;
  const cell = cellFromEvent(event, normalCols.value, normalRows.value);
  if (!cell) return;
  const left = Math.min(selectionStart.col, cell.col);
  const top = Math.min(selectionStart.row, cell.row);
  const width = Math.abs(cell.col - selectionStart.col) + 1;
  const height = Math.abs(cell.row - selectionStart.row) + 1;
  const ids: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: number[] = [];
    for (let x = 0; x < width; x += 1) {
      const raw = normalSheetCellToRawTileId(normalCellIndex.value, left + x, top + y);
      if (raw === null) return;
      row.push(normalTileGlobalId(raw));
    }
    ids.push(row);
  }
  store.selectedTileId = ids[0][0];
  store.selectedTileArea = { width, height, ids };
  const size = tileSize.value;
  selectionBox.value = { left: left * size, top: top * size, width: width * size, height: height * size };
}

function finishNormalSelection(event: PointerEvent): void {
  if (selectionPointer !== event.pointerId) return;
  selectionStart = null;
  selectionPointer = null;
  if (event.currentTarget instanceof HTMLElement && event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
}

function setSelectionBox(col: number, row: number): void {
  const size = tileSize.value;
  selectionBox.value = { left: col * size, top: row * size, width: size, height: size };
}

function selectTool(tool: 'pen' | 'rectangle' | 'fill'): void {
  mapTools.placePlayerStart = false;
  if (store.currentLayer === 'events') store.currentLayer = 'auto';
  store.currentTool = tool;
}

function setEraser(): void {
  mapTools.placePlayerStart = false;
  if (store.currentLayer === 'regions') { mapTools.regionId = 0; return; }
  if (store.currentLayer === 'events') store.currentLayer = 'auto';
  store.selectedTileArea = null;
  store.selectedTileId = 0;
  selectionBox.value = null;
}

const selectionStyle = computed<CSSProperties>(() => {
  const box = selectionBox.value;
  if (!box) return { display: 'none' };
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`
  };
});

const autotileCanvasWidth = computed(() => autotileGridCols * tileSize.value);
const autotileCanvasHeight = computed(() => autotileGridRows.value * tileSize.value);
</script>

<template>
  <div class="rmva-palette">
    <h3>{{ $t('map.tileset.title') }}</h3>
    <div
      class="rmva-palette__modes"
      role="group"
      :aria-label="chinese ? '编辑模式' : 'Edit mode'"
    >
      <button
        v-for="mode in modes"
        :key="mode.id"
        type="button"
        class="rmva-palette__mode"
        :class="{ active: store.currentLayer === mode.id }"
        :aria-pressed="store.currentLayer === mode.id"
        :aria-label="mode.label"
        :title="mode.label"
        @click="selectMode(mode.id)"
      >
        <svg
          v-if="mode.id === 'auto'"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect
            x="3"
            y="3"
            width="7"
            height="7"
          />
          <rect
            x="14"
            y="3"
            width="7"
            height="7"
          />
          <rect
            x="3"
            y="14"
            width="7"
            height="7"
          />
          <rect
            x="14"
            y="14"
            width="7"
            height="7"
          />
        </svg>
        <svg
          v-else-if="mode.id === '3'"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="4"
            width="16"
            height="16"
          />
          <path d="M12 4v16M12 8l4-4M12 13l8-8M12 18l8-8M16 20l4-4" />
        </svg>
        <svg
          v-else-if="mode.id === 'regions'"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
        </svg>
      </button>
    </div>

    <div
      class="rmva-palette__tools"
      role="toolbar"
      :aria-label="$t('map.tileset.title')"
    >
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: mapTools.placePlayerStart }"
        :aria-pressed="mapTools.placePlayerStart"
        :title="chinese ? '放置玩家初始位置' : 'Place player start position'"
        :aria-label="chinese ? '放置玩家初始位置' : 'Place player start position'"
        @click="mapTools.placePlayerStart = true"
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
      </button>
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'pen' }"
        :aria-pressed="store.currentTool === 'pen'"
        :aria-label="$t('map.tileset.penLabel')"
        :title="$t('map.tileset.penLabel')"
        @click="selectTool('pen')"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m16 3 5 5-12 12-6 1 1-6Z M14 5l5 5 M4 15l5 5" />
        </svg>
      </button>
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'rectangle' }"
        :aria-pressed="store.currentTool === 'rectangle'"
        :aria-label="$t('map.tileset.rectangleLabel')"
        :title="$t('map.tileset.rectangleLabel')"
        @click="selectTool('rectangle')"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="5"
            width="16"
            height="14"
            stroke-dasharray="3 2"
          />
        </svg>
      </button>
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'fill' }"
        :aria-pressed="store.currentTool === 'fill'"
        :aria-label="$t('map.tileset.fillLabel')"
        :title="$t('map.tileset.fillLabel')"
        @click="selectTool('fill')"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m3 12 8-8 8 8-8 8Z M2 12h18 M8 2l5 5 M20 14s-2 3-2 4a2 2 0 0 0 4 0c0-1-2-4-2-4Z" />
        </svg>
      </button>
      <span
        class="rmva-palette__tool-divider"
        aria-hidden="true"
      />
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentLayer === 'regions' ? mapTools.regionId === 0 : store.selectedTileId === 0 }"
        :aria-pressed="store.currentLayer === 'regions' ? mapTools.regionId === 0 : store.selectedTileId === 0"
        :aria-label="$t('map.tileset.eraserLabel')"
        :title="$t('map.tileset.eraserLabel')"
        @click="setEraser"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="m4 13 9-9 7 7-9 9H7l-3-3Z M9 8l7 7 M11 20h10" />
        </svg>
      </button>
    </div>
    <div class="rmva-palette__current">
      {{ $t('map.tileset.selectedId') }} <strong>{{ store.currentLayer === 'regions' ? mapTools.regionId : store.selectedTileId }}</strong>
    </div>
    <div
      v-if="store.currentLayer === 'regions'"
      class="rmva-palette__regions"
      :aria-label="chinese ? '区域编号' : 'Region ID'"
    >
      <button
        v-for="id in 64"
        :key="id"
        type="button"
        :aria-pressed="mapTools.regionId === id - 1"
        :class="{ active: mapTools.regionId === id - 1 }"
        :style="{ backgroundColor: id > 1 ? `hsl(${(id - 1) * 47 % 360} 65% 30%)` : 'transparent' }"
        @click="mapTools.regionId = id - 1"
      >
        {{ id - 1 }}
      </button>
    </div>

    <p
      v-else-if="availableSheets.length === 0"
      class="rmva-palette__empty"
    >
      {{ $t('map.tileset.noTilesets') }}
    </p>

    <div
      v-else
      class="rmva-palette__box"
    >
      <div class="rmva-palette__tabs">
        <button
          v-for="sheet in availableSheets"
          :key="sheet.slot"
          type="button"
          class="rmva-palette__tab"
          :class="{ active: activeSlot === sheet.slot }"
          @click="activeSlot = sheet.slot"
        >
          {{ sheet.label }}
        </button>
      </div>

      <div class="rmva-palette__scroll">
        <div
          v-if="activeSheet?.kind === 'autotile'"
          class="rmva-palette__surface"
          :style="{ width: `${autotileCanvasWidth}px`, height: `${autotileCanvasHeight}px` }"
          @mousedown.prevent="selectAutotile"
        >
          <canvas
            ref="autotileCanvas"
            class="rmva-palette__canvas"
            :width="autotileCanvasWidth"
            :height="autotileCanvasHeight"
          />
          <div
            class="rmva-palette__selection"
            :style="selectionStyle"
          />
        </div>

        <div
          v-else-if="activeImage"
          class="rmva-palette__surface"
          :style="{ width: `${activeImage.width}px`, height: `${activeImage.height}px` }"
          @pointerdown.prevent="selectNormal"
          @pointermove="updateNormalSelection"
          @pointerup="finishNormalSelection"
          @pointercancel="finishNormalSelection"
          @lostpointercapture="finishNormalSelection"
          @dragstart.prevent
        >
          <canvas
            ref="normalCanvas"
            class="rmva-palette__canvas"
            :width="activeImage.width"
            :height="activeImage.height"
          />
          <div
            class="rmva-palette__selection"
            :style="selectionStyle"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rmva-palette__regions { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2px; padding: 8px; }
.rmva-palette__regions button { padding: 0; min-height: 28px; color: #fff; border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); cursor: pointer; }
.rmva-palette__regions button:first-child { color: var(--medot-text-strong, #e6edf3); }
.rmva-palette__regions button[aria-pressed='true'] { outline: 2px solid var(--medot-text-strong, #e6edf3); outline-offset: -3px; }
.rmva-palette {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 20px;
  box-sizing: border-box;
  color: var(--medot-text-strong, #e6edf3);
}

.rmva-palette h3 {
  margin: 0 0 16px;
  padding-bottom: 12px;
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--medot-heading, #f0f6fc);
  border-bottom: 1px solid var(--medot-border, #30363d);
}

.rmva-palette__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  padding: 4px;
  margin-bottom: 8px;
  min-width: 0;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
}
.rmva-palette__modes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  margin-bottom: 10px;
  min-width: 0;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
}
.rmva-palette__mode {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  height: 32px;
  padding: 0;
  background: transparent;
  color: var(--medot-muted, #8b949e);
  border: 1px solid transparent;
  border-radius: var(--ui-radius, 0px);
  cursor: pointer;
}
.rmva-palette__mode svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rmva-palette__mode.active {
  color: var(--medot-text-strong, #e6edf3);
  background: var(--medot-border, #30363d);
  border-color: var(--medot-border-strong, #484f58);
}
.rmva-palette__mode:hover { color: var(--medot-text-strong, #e6edf3); }
.rmva-palette__mode:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: -2px; }

.rmva-palette__tool {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 8px;
  color: var(--medot-muted, #8b949e);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--ui-radius, 0px);
  cursor: pointer;
  transition: background-color 0.1s, color 0.1s;
}

.rmva-palette__tool svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.rmva-palette__tool-divider { width: 1px; height: 22px; margin: 0 4px; background: var(--medot-border, #30363d); }
.rmva-palette__tool:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 1px; }
.rmva-palette__tool:active { background: var(--medot-border, #30363d); }

.rmva-palette__tool:hover {
  color: var(--medot-text, #c9d1d9);
  background-color: var(--medot-raised, #21262d);
  border-color: var(--medot-muted, #8b949e);
}

.rmva-palette__tool.active {
  color: var(--medot-text-strong, #e6edf3);
  background: var(--medot-border, #30363d);
  border-color: var(--medot-subtle, #6e7681);
  box-shadow: inset 0 1px 2px var(--medot-canvas, #0d1117);
}

.rmva-palette__current {
  padding: 0 2px;
  margin-bottom: 12px;
  font-size: 11px;
  color: var(--medot-muted, #8b949e);
}

.rmva-palette__current strong {
  color: var(--medot-accent, #58a6ff);
}

.rmva-palette__empty {
  padding: 20px;
  font-size: 0.9rem;
  text-align: center;
  color: var(--medot-muted, #8b949e);
  border: 1px dashed var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
}

.rmva-palette__box {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  background-color: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  overflow: hidden;
}

.rmva-palette__tabs {
  display: flex;
  overflow-x: auto;
  background-color: var(--medot-surface, #161b22);
  border-bottom: 1px solid var(--medot-border, #30363d);
}

.rmva-palette__tab {
  flex: 0 0 auto;
  padding: 10px 16px;
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
  color: var(--medot-muted, #8b949e);
  background: transparent;
  border: none;
  border-right: 1px solid var(--medot-border, #30363d);
  cursor: pointer;
  transition: all 0.2s ease;
}

.rmva-palette__tab:hover {
  color: var(--medot-text, #c9d1d9);
  background-color: rgb(var(--medot-neutral-wash-rgb, 255 255 255) / 0.05);
}

.rmva-palette__tab.active {
  color: var(--medot-accent, #58a6ff);
  font-weight: 600;
  background-color: var(--medot-canvas, #0d1117);
  box-shadow: inset 0 2px 0 var(--medot-accent, #58a6ff);
}

.rmva-palette__scroll {
  flex: 1;
  min-height: 0;
  padding: 8px;
  overflow: auto;
}

.rmva-palette__surface {
  position: relative;
  cursor: crosshair;
  user-select: none;
}

.rmva-palette__canvas {
  display: block;
  image-rendering: pixelated;
  pointer-events: none;
}

.rmva-palette__selection {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid var(--medot-accent, #58a6ff);
  border-radius: var(--ui-radius, 0px);
  box-shadow: 0 0 8px rgb(var(--medot-accent-rgb, 88 166 255) / 0.6), inset 0 0 4px rgb(var(--medot-accent-rgb, 88 166 255) / 0.4);
  pointer-events: none;
}
</style>
