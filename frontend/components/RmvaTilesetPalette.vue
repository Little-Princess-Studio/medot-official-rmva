<script setup lang="ts">
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue';
import { useProjectStore } from '../../../store/useProjectStore';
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
  const cell = cellFromEvent(event, autotileGridCols, autotileGridRows.value);
  if (!cell) return;
  const i = cell.row * autotileGridCols + cell.col;
  const kind = activeKinds.value[i];
  if (kind === undefined) return;
  store.selectedTileArea = null;
  store.selectedTileId = autotileSwatchGlobalId(kind);
  setSelectionBox(cell.col, cell.row);
}

function selectNormal(event: MouseEvent): void {
  const cell = cellFromEvent(event, normalCols.value, normalRows.value);
  if (!cell) return;
  const raw = normalSheetCellToRawTileId(normalCellIndex.value, cell.col, cell.row);
  if (raw === null) return;
  store.selectedTileArea = null;
  store.selectedTileId = normalTileGlobalId(raw);
  setSelectionBox(cell.col, cell.row);
}

function setSelectionBox(col: number, row: number): void {
  const size = tileSize.value;
  selectionBox.value = { left: col * size, top: row * size, width: size, height: size };
}

function selectTool(tool: 'pen' | 'rectangle' | 'fill'): void {
  store.currentTool = tool;
}

function setEraser(): void {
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

    <div class="rmva-palette__tools">
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'pen' }"
        @click="selectTool('pen')"
      >
        ✎ {{ $t('map.tileset.penLabel') }}
      </button>
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'rectangle' }"
        @click="selectTool('rectangle')"
      >
        ▧ {{ $t('map.tileset.rectangleLabel') }}
      </button>
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.currentTool === 'fill' }"
        @click="selectTool('fill')"
      >
        ♨ {{ $t('map.tileset.fillLabel') }}
      </button>
    </div>

    <div class="rmva-palette__tools rmva-palette__tools--bottom">
      <button
        type="button"
        class="rmva-palette__tool"
        :class="{ active: store.selectedTileId === 0 }"
        @click="setEraser"
      >
        {{ $t('map.tileset.eraserLabel') }}
      </button>
      <div class="rmva-palette__current">
        {{ $t('map.tileset.selectedId') }} <strong>{{ store.selectedTileId }}</strong>
      </div>
    </div>

    <p
      v-if="availableSheets.length === 0"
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
          @mousedown.prevent="selectNormal"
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
.rmva-palette {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 20px;
  box-sizing: border-box;
  color: #e2e8f0;
}

.rmva-palette h3 {
  margin: 0 0 16px;
  padding-bottom: 12px;
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: #f8fafc;
  border-bottom: 1px solid #30363d;
}

.rmva-palette__tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.rmva-palette__tools--bottom {
  justify-content: space-between;
  margin-bottom: 15px;
}

.rmva-palette__tool {
  padding: 8px 14px;
  font-size: 0.9rem;
  font-weight: 500;
  color: #8b949e;
  background-color: #161b22;
  border: 1px solid #30363d;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.rmva-palette__tool:hover {
  color: #c9d1d9;
  background-color: #21262d;
  border-color: #8b949e;
}

.rmva-palette__tool.active {
  color: #fff;
  background: linear-gradient(135deg, #1f6feb 0%, #388bfd 100%);
  border-color: #58a6ff;
  box-shadow: 0 4px 12px rgba(31, 111, 235, 0.3);
}

.rmva-palette__current {
  padding: 6px 12px;
  font-size: 0.9rem;
  color: #8b949e;
  background: rgba(48, 54, 61, 0.3);
  border: 1px dashed #30363d;
  border-radius: 6px;
}

.rmva-palette__current strong {
  color: #58a6ff;
}

.rmva-palette__empty {
  padding: 20px;
  font-size: 0.9rem;
  text-align: center;
  color: #8b949e;
  border: 1px dashed #30363d;
  border-radius: 8px;
}

.rmva-palette__box {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  background-color: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  overflow: hidden;
}

.rmva-palette__tabs {
  display: flex;
  overflow-x: auto;
  background-color: #161b22;
  border-bottom: 1px solid #30363d;
}

.rmva-palette__tab {
  flex: 0 0 auto;
  padding: 10px 16px;
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
  color: #8b949e;
  background: transparent;
  border: none;
  border-right: 1px solid #30363d;
  cursor: pointer;
  transition: all 0.2s ease;
}

.rmva-palette__tab:hover {
  color: #c9d1d9;
  background-color: rgba(255, 255, 255, 0.05);
}

.rmva-palette__tab.active {
  color: #58a6ff;
  font-weight: 600;
  background-color: #0d1117;
  box-shadow: inset 0 2px 0 #58a6ff;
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
  border: 2px solid #58a6ff;
  border-radius: 2px;
  box-shadow: 0 0 8px rgba(88, 166, 255, 0.6), inset 0 0 4px rgba(88, 166, 255, 0.4);
  pointer-events: none;
}
</style>
