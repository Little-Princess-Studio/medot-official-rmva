<script setup lang="ts">
import { computed, inject, nextTick, ref, watch, type ComponentPublicInstance } from 'vue';
import { i18n } from '@core/i18n';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { listGraphicNames, resolveGraphicUrl } from '../../graphicResolver';
import RmvaImagePreviewModal from './RmvaImagePreviewModal.vue';
import { useImagePreview } from './useImagePreview';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: string): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
const preview = useImagePreview();

const CHARACTER_COUNT = 8;
const WALK_COLUMNS = 3;
const DIRECTION_ROWS = 4;
const SHEET_COLUMNS = 4;
const SHEET_ROWS = 2;
const PREVIEW_SIZE = 72;
const CELL_SIZE = 48;

const pickerOpen = ref(false);
const names = ref<string[]>([]);
const previewCanvas = ref<HTMLCanvasElement | null>(null);
const previewImage = ref<HTMLImageElement | null>(null);
const pickerImage = ref<HTMLImageElement | null>(null);
const previewUrl = ref('');
const pickerUrl = ref('');
const draftName = ref('');
const loadFailed = ref(false);
const pickerLoadFailed = ref(false);
const cellCanvases = new Map<number, HTMLCanvasElement>();
let previewGeneration = 0;
let pickerGeneration = 0;
let namesGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);
const characterName = computed<string>(() => typeof props.modelValue === 'string' ? props.modelValue : '');

const coerceIndex = (value: unknown): number => {
  const numeric = typeof value === 'number' || typeof value === 'string' ? Number(value) : 0;
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.floor(numeric);
};

const isSingleCharacterSheet = (name: string): boolean => name.startsWith('$') || name.startsWith('!$');
const characterIndex = computed<number>(() => coerceIndex(rowContext?.row.value.characterIndex));
const safeCharacterIndex = computed<number>(() => isSingleCharacterSheet(characterName.value) ? 0 : Math.min(CHARACTER_COUNT - 1, Math.max(0, characterIndex.value)));
const activeDraftName = computed<string>(() => draftName.value);
const draftCellCount = computed<number>(() => isSingleCharacterSheet(activeDraftName.value) ? 1 : CHARACTER_COUNT);

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Unable to load ${url}`));
  img.src = url;
});

const drawPlaceholder = (canvas: HTMLCanvasElement | null, size: number): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#30363d';
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(6, 6, size - 12, size - 12);
  ctx.setLineDash([]);
};

const drawCharacter = (
  canvas: HTMLCanvasElement | null,
  img: HTMLImageElement | null,
  name: string,
  index: number,
  targetSize: number
): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, targetSize, targetSize);
  if (!img) {
    drawPlaceholder(canvas, targetSize);
    return;
  }

  const isSingle = isSingleCharacterSheet(name);
  const safeIndex = isSingle ? 0 : Math.min(CHARACTER_COUNT - 1, Math.max(0, index));
  const cellW = img.width / (isSingle ? WALK_COLUMNS : WALK_COLUMNS * SHEET_COLUMNS);
  const cellH = img.height / (isSingle ? DIRECTION_ROWS : DIRECTION_ROWS * SHEET_ROWS);
  const blockCol = isSingle ? 0 : safeIndex % SHEET_COLUMNS;
  const blockRow = isSingle ? 0 : Math.floor(safeIndex / SHEET_COLUMNS);
  const srcX = (isSingle ? 0 : blockCol * WALK_COLUMNS * cellW) + cellW;
  const srcY = isSingle ? 0 : blockRow * DIRECTION_ROWS * cellH;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, srcX, srcY, cellW, cellH, 0, 0, targetSize, targetSize);
};

const drawPreview = (): void => {
  drawCharacter(previewCanvas.value, previewImage.value, characterName.value, safeCharacterIndex.value, PREVIEW_SIZE);
};

const drawPicker = (): void => {
  for (const [index, canvas] of cellCanvases.entries()) {
    drawCharacter(canvas, pickerImage.value, activeDraftName.value, index, CELL_SIZE);
  }
};

const loadNames = async (): Promise<void> => {
  const generation = namesGeneration + 1;
  namesGeneration = generation;
  const nextNames = await listGraphicNames('Characters', graphicsDir.value, rtpPath.value);
  if (generation !== namesGeneration) return;
  names.value = nextNames;
};

const loadPreview = async (): Promise<void> => {
  const generation = previewGeneration + 1;
  previewGeneration = generation;
  previewImage.value = null;
  previewUrl.value = '';
  loadFailed.value = false;

  if (characterName.value.length === 0) {
    await nextTick();
    drawPreview();
    return;
  }

  const url = await resolveGraphicUrl(characterName.value, 'Characters', graphicsDir.value, rtpPath.value);
  if (generation !== previewGeneration) return;
  previewUrl.value = url ?? '';
  if (!url) {
    loadFailed.value = true;
    await nextTick();
    drawPreview();
    return;
  }

  try {
    const img = await loadImage(url);
    if (generation !== previewGeneration) return;
    previewImage.value = img;
  } catch {
    if (generation !== previewGeneration) return;
    loadFailed.value = true;
  }
  await nextTick();
  drawPreview();
};

const loadPickerImage = async (): Promise<void> => {
  const generation = pickerGeneration + 1;
  pickerGeneration = generation;
  pickerImage.value = null;
  pickerUrl.value = '';
  pickerLoadFailed.value = false;
  cellCanvases.clear();

  if (activeDraftName.value.length === 0) {
    await nextTick();
    drawPicker();
    return;
  }

  const url = await resolveGraphicUrl(activeDraftName.value, 'Characters', graphicsDir.value, rtpPath.value);
  if (generation !== pickerGeneration) return;
  pickerUrl.value = url ?? '';
  if (!url) {
    pickerLoadFailed.value = true;
    await nextTick();
    drawPicker();
    return;
  }

  try {
    const img = await loadImage(url);
    if (generation !== pickerGeneration) return;
    pickerImage.value = img;
  } catch {
    if (generation !== pickerGeneration) return;
    pickerLoadFailed.value = true;
  }
  await nextTick();
  drawPicker();
};

const setCellCanvas = (el: Element | ComponentPublicInstance | null, index: number): void => {
  if (el instanceof HTMLCanvasElement) {
    cellCanvases.set(index, el);
    drawCharacter(el, pickerImage.value, activeDraftName.value, index, CELL_SIZE);
  } else {
    cellCanvases.delete(index);
  }
};

const openPicker = async (): Promise<void> => {
  pickerOpen.value = !pickerOpen.value;
  if (!pickerOpen.value) return;
  draftName.value = characterName.value;
  await loadNames();
  await loadPickerImage();
};

const closePicker = (): void => {
  pickerOpen.value = false;
};

const openPreview = (): void => {
  preview.open(previewUrl.value, characterName.value);
};

const chooseSheet = async (name: string): Promise<void> => {
  draftName.value = name;
  await loadPickerImage();
};

const commitSelection = (name: string, index: number): void => {
  const safeIndex = isSingleCharacterSheet(name) ? 0 : Math.min(CHARACTER_COUNT - 1, Math.max(0, Math.floor(index)));
  if (rowContext) {
    rowContext.setFields({ characterName: name, characterIndex: safeIndex });
  } else {
    emit('update:modelValue', name);
  }
  closePicker();
};

watch([characterName, safeCharacterIndex, graphicsDir, rtpPath], () => {
  void loadPreview();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadNames();
}, { immediate: true });
</script>

<template>
  <div
    class="rmva-graphic-pair"
    :data-field="field.name"
    @keydown.esc.stop.prevent="closePicker"
  >
    <button
      type="button"
      class="rmva-graphic-pair__trigger"
      :aria-expanded="pickerOpen"
      :aria-label="field.label"
      @click="openPicker"
    >
      <span
        class="rmva-graphic-pair__preview"
        :class="{ 'rmva-graphic-pair__preview--missing': loadFailed }"
        :title="$t('schemaWidgets.assets.viewFullSize')"
        @contextmenu.prevent.stop="openPreview"
      >
        <canvas
          ref="previewCanvas"
          :width="PREVIEW_SIZE"
          :height="PREVIEW_SIZE"
        />
      </span>
      <span class="rmva-graphic-pair__details">
        <span class="rmva-graphic-pair__kind">{{ field.label }}</span>
        <span
          class="rmva-graphic-pair__name"
          :class="{ 'rmva-graphic-pair__name--empty': !characterName }"
        >
          {{ characterName || $t('common.none') }}
        </span>
        <span class="rmva-graphic-pair__meta">#{{ safeCharacterIndex }}</span>
      </span>
      <span
        class="rmva-graphic-pair__change"
        aria-hidden="true"
      >{{ $t('schemaWidgets.assets.change') }}</span>
    </button>

    <div
      v-if="pickerOpen"
      class="rmva-graphic-pair__picker"
      role="dialog"
      :aria-label="field.label"
    >
      <div
        class="rmva-graphic-pair__sheet-list"
        role="listbox"
      >
        <button
          type="button"
          class="rmva-graphic-pair__sheet-option rmva-graphic-pair__sheet-option--none"
          :class="{ 'rmva-graphic-pair__sheet-option--selected': activeDraftName.length === 0 }"
          @click="commitSelection('', 0)"
        >
          {{ $t('common.none') }}
        </button>
        <button
          v-for="name in names"
          :key="name"
          type="button"
          class="rmva-graphic-pair__sheet-option"
          :class="{ 'rmva-graphic-pair__sheet-option--selected': activeDraftName === name }"
          @click="chooseSheet(name)"
        >
          {{ name }}
        </button>
        <p
          v-if="names.length === 0"
          class="rmva-graphic-pair__empty"
        >
          {{ $t('schemaWidgets.assets.noGraphicsFound') }}
        </p>
      </div>

      <div class="rmva-graphic-pair__cell-panel">
        <div class="rmva-graphic-pair__panel-heading">
          <span>{{ activeDraftName || $t('common.none') }}</span>
          <span
            v-if="pickerUrl"
            class="rmva-graphic-pair__source"
          >{{ pickerUrl }}</span>
        </div>
        <p
          v-if="activeDraftName.length === 0"
          class="rmva-graphic-pair__empty"
        >
          {{ $t('common.none') }}
        </p>
        <p
          v-else-if="pickerLoadFailed"
          class="rmva-graphic-pair__empty"
        >
          {{ $t('schemaWidgets.assets.noGraphicsFound') }}
        </p>
        <div
          v-else
          class="rmva-graphic-pair__grid rmva-graphic-pair__grid--characters"
          role="grid"
        >
          <button
            v-for="index in draftCellCount"
            :key="index - 1"
            type="button"
            class="rmva-graphic-pair__cell"
            :class="{ 'rmva-graphic-pair__cell--selected': activeDraftName === characterName && safeCharacterIndex === index - 1 }"
            :data-graphic-index="index - 1"
            :aria-label="`#${index - 1}`"
            @click="commitSelection(activeDraftName, index - 1)"
          >
            <canvas
              :ref="(el) => setCellCanvas(el, index - 1)"
              :width="CELL_SIZE"
              :height="CELL_SIZE"
            />
            <span class="rmva-graphic-pair__cell-index">{{ index - 1 }}</span>
          </button>
        </div>
      </div>
    </div>

    <RmvaImagePreviewModal
      :open="preview.isOpen.value"
      :src="preview.src.value"
      :alt="preview.alt.value"
      @close="preview.close"
    />
  </div>
</template>

<style scoped>
.rmva-graphic-pair {
  position: relative;
  display: inline-grid;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-graphic-pair__trigger {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  width: min(256px, 100%);
  gap: 8px 10px;
  align-items: center;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.rmva-graphic-pair__trigger:hover,
.rmva-graphic-pair__trigger:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-graphic-pair__preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 80px;
  height: 80px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
}

.rmva-graphic-pair__trigger:hover .rmva-graphic-pair__preview,
.rmva-graphic-pair__trigger:focus-visible .rmva-graphic-pair__preview {
  border-color: rgb(var(--medot-accent-rgb, 88 166 255) / 0.7);
}

.rmva-graphic-pair__preview--missing {
  opacity: 0.78;
}

.rmva-graphic-pair__preview canvas,
.rmva-graphic-pair__cell canvas {
  display: block;
  image-rendering: pixelated;
}

.rmva-graphic-pair__details {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.rmva-graphic-pair__kind {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rmva-graphic-pair__name {
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-graphic-pair__name--empty,
.rmva-graphic-pair__empty {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-graphic-pair__meta,
.rmva-graphic-pair__change {
  justify-self: start;
  border-radius: var(--ui-radius, 0px);
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
}

.rmva-graphic-pair__meta {
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
}

.rmva-graphic-pair__change {
  grid-column: 1 / -1;
  border: 1px solid rgb(var(--medot-accent-rgb, 88 166 255) / 0.45);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
}

.rmva-graphic-pair__picker {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: minmax(128px, 0.72fr) minmax(220px, 1fr);
  width: min(560px, 90vw);
  max-height: 360px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  box-shadow: none;
  overflow: hidden;
}

.rmva-graphic-pair__sheet-list {
  display: grid;
  align-content: start;
  gap: 4px;
  min-height: 0;
  overflow: auto;
  border-right: 1px solid var(--medot-border, #30363d);
  padding: 6px;
}

.rmva-graphic-pair__sheet-option {
  width: 100%;
  border: 0;
  border-radius: var(--ui-radius, 0px);
  background: transparent;
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  text-align: left;
  cursor: pointer;
  outline: none;
}

.rmva-graphic-pair__sheet-option:hover,
.rmva-graphic-pair__sheet-option:focus-visible,
.rmva-graphic-pair__sheet-option--selected {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
}

.rmva-graphic-pair__sheet-option--none {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-graphic-pair__cell-panel {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}

.rmva-graphic-pair__panel-heading {
  display: grid;
  gap: 2px;
  border-bottom: 1px solid var(--medot-border, #30363d);
  background: var(--medot-raised, #21262d);
  padding: 10px 12px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 700;
}

.rmva-graphic-pair__source {
  overflow: hidden;
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-graphic-pair__grid {
  display: grid;
  gap: 8px;
  min-height: 0;
  overflow: auto;
  padding: 10px;
}

.rmva-graphic-pair__grid--characters {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.rmva-graphic-pair__cell {
  display: grid;
  justify-items: center;
  gap: 4px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-muted, #8b949e);
  padding: 6px 4px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.rmva-graphic-pair__cell:hover,
.rmva-graphic-pair__cell:focus-visible,
.rmva-graphic-pair__cell--selected {
  border-color: var(--medot-accent, #58a6ff);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
}

.rmva-graphic-pair__cell--selected {
  box-shadow: inset 0 0 0 1px rgb(var(--medot-accent-rgb, 88 166 255) / 0.45);
}

.rmva-graphic-pair__cell-index {
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}

.rmva-graphic-pair__empty {
  margin: 10px 12px;
  font-size: 13px;
}
</style>
