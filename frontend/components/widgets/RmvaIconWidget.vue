<script lang="ts">
export type IconPopoverPlacementInput = {
  triggerTop: number;
  triggerBottom: number;
  triggerLeft: number;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  maxHeight: number;
  gap: number;
  padding: number;
};

export type IconPopoverPlacement = {
  opensUp: boolean;
  alignsRight: boolean;
  maxHeight: number;
};

export const getIconPopoverPlacement = (input: IconPopoverPlacementInput): IconPopoverPlacement => {
  const spaceBelow = Math.max(0, input.viewportHeight - input.triggerBottom - input.gap - input.padding);
  const spaceAbove = Math.max(0, input.triggerTop - input.gap - input.padding);
  const desiredHeight = Math.min(input.maxHeight, input.popoverHeight);
  const opensUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
  const availableHeight = opensUp ? spaceAbove : spaceBelow;

  return {
    opensUp,
    alignsRight: input.triggerLeft + input.popoverWidth > input.viewportWidth - input.padding,
    maxHeight: Math.min(input.maxHeight, Math.max(0, availableHeight))
  };
};
</script>

<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import {
  graphicPathToUrl,
  iconSetCandidatePaths,
  ICON_COLUMNS,
  ICON_SIZE
} from '../../graphicResolver';
import RmvaImagePreviewModal from './RmvaImagePreviewModal.vue';
import { useImagePreview } from './useImagePreview';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: number): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const preview = useImagePreview();

const PREVIEW_SIZE = 36;
const CELL_SIZE = 32;
const POPOVER_MAX_HEIGHT = 360;
const POPOVER_GAP = 8;
const VIEWPORT_PADDING = 12;

const pickerOpen = ref(false);
const pickerOpensUp = ref(false);
const pickerAlignsRight = ref(false);
const pickerMaxHeight = ref(POPOVER_MAX_HEIGHT);
const iconImage = ref<HTMLImageElement | null>(null);
const iconSetUrl = ref('');
const loadFailed = ref(false);
const triggerElement = ref<HTMLButtonElement | null>(null);
const popoverElement = ref<HTMLElement | null>(null);
const previewCanvas = ref<HTMLCanvasElement | null>(null);
const cellCanvases = new Map<number, HTMLCanvasElement>();
let loadGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);

const coerceIconIndex = (value: unknown): number => {
  const numeric = typeof value === 'number' || typeof value === 'string' ? Number(value) : 0;
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.floor(numeric);
};

const selectedIndex = computed<number>(() => coerceIconIndex(props.modelValue));
const iconRows = computed<number>(() => iconImage.value ? Math.floor(iconImage.value.height / ICON_SIZE) : 0);
const iconCount = computed<number>(() => Math.max(1, iconRows.value * ICON_COLUMNS));

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Unable to load ${url}`));
  img.src = url;
});

const drawIcon = (canvas: HTMLCanvasElement | null, index: number, targetSize: number): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, targetSize, targetSize);

  if (index === 0) {
    ctx.strokeStyle = '#30363d';
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(4, 4, targetSize - 8, targetSize - 8);
    ctx.setLineDash([]);
    return;
  }

  const img = iconImage.value;
  if (!img) return;
  const safeIndex = Math.max(0, Math.min(index, iconCount.value - 1));
  const col = safeIndex % ICON_COLUMNS;
  const row = Math.floor(safeIndex / ICON_COLUMNS);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    img,
    col * ICON_SIZE,
    row * ICON_SIZE,
    ICON_SIZE,
    ICON_SIZE,
    0,
    0,
    targetSize,
    targetSize
  );
};

const drawPreview = (): void => {
  drawIcon(previewCanvas.value, selectedIndex.value, PREVIEW_SIZE);
};

const drawPicker = (): void => {
  for (const [index, canvas] of cellCanvases.entries()) {
    drawIcon(canvas, index, CELL_SIZE);
  }
};

const redraw = async (): Promise<void> => {
  if (loadFailed.value && !iconImage.value) return;
  await nextTick();
  drawPreview();
  if (pickerOpen.value) drawPicker();
};

const loadIconSet = async (): Promise<void> => {
  const generation = loadGeneration + 1;
  loadGeneration = generation;
  iconImage.value = null;
  iconSetUrl.value = '';
  loadFailed.value = false;
  cellCanvases.clear();

  const candidates = iconSetCandidatePaths(graphicsDir.value, rtpPath.value);
  for (const absPath of candidates) {
    const url = graphicPathToUrl(absPath);
    try {
      const img = await loadImage(url);
      if (generation !== loadGeneration) return;
      iconImage.value = img;
      iconSetUrl.value = url;
      await redraw();
      return;
    } catch {
      // Try the next candidate path: project first, then RTP.
    }
  }

  if (generation !== loadGeneration) return;
  loadFailed.value = true;
};

const setCellCanvas = (el: Element | ComponentPublicInstance | null, index: number): void => {
  if (el instanceof HTMLCanvasElement) {
    cellCanvases.set(index, el);
    drawIcon(el, index, CELL_SIZE);
  } else {
    cellCanvases.delete(index);
  }
};

const resetPickerPlacement = (): void => {
  pickerOpensUp.value = false;
  pickerAlignsRight.value = false;
  pickerMaxHeight.value = POPOVER_MAX_HEIGHT;
};

const updatePickerPlacement = (): void => {
  const trigger = triggerElement.value;
  const popover = popoverElement.value;
  if (!trigger || !popover) {
    resetPickerPlacement();
    return;
  }

  const triggerRect = trigger.getBoundingClientRect();
  const popoverRect = popover.getBoundingClientRect();
  const placement = getIconPopoverPlacement({
    triggerTop: triggerRect.top,
    triggerBottom: triggerRect.bottom,
    triggerLeft: triggerRect.left,
    popoverWidth: popoverRect.width,
    popoverHeight: Math.max(popoverRect.height, popover.scrollHeight),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    maxHeight: POPOVER_MAX_HEIGHT,
    gap: POPOVER_GAP,
    padding: VIEWPORT_PADDING
  });

  pickerOpensUp.value = placement.opensUp;
  pickerAlignsRight.value = placement.alignsRight;
  pickerMaxHeight.value = placement.maxHeight;
};

const togglePicker = async (): Promise<void> => {
  if (loadFailed.value) return;
  if (pickerOpen.value) {
    closePicker();
    return;
  }
  pickerOpen.value = true;
  await nextTick();
  updatePickerPlacement();
  await redraw();
};

const closePicker = (): void => {
  pickerOpen.value = false;
  resetPickerPlacement();
};

const openPreview = (): void => {
  preview.open(iconSetUrl.value, 'IconSet');
};

const chooseIcon = (index: number): void => {
  emit('update:modelValue', index);
  closePicker();
};

const handleFallbackInput = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  emit('update:modelValue', coerceIconIndex(target.value));
};

watch([graphicsDir, rtpPath], () => {
  void loadIconSet();
}, { immediate: true });

watch(selectedIndex, () => {
  void redraw();
});
</script>

<template>
  <div
    class="rmva-icon-widget"
    :data-field="field.name"
    @keydown.esc.stop.prevent="closePicker"
  >
    <button
      ref="triggerElement"
      type="button"
      class="rmva-icon-widget__trigger"
      :aria-expanded="pickerOpen"
      :aria-label="$t('schemaWidgets.assets.chooseIcon')"
      :disabled="loadFailed"
      @click="togglePicker"
    >
      <span
        class="rmva-icon-widget__preview"
        :title="$t('schemaWidgets.assets.viewFullSize')"
        @contextmenu.prevent.stop="openPreview"
      >
        <canvas
          ref="previewCanvas"
          :width="PREVIEW_SIZE"
          :height="PREVIEW_SIZE"
        />
      </span>
      <span class="rmva-icon-widget__caption">#{{ selectedIndex }}</span>
    </button>

    <label
      v-if="loadFailed"
      class="rmva-icon-widget__fallback"
    >
      <span class="rmva-icon-widget__missing">{{ $t('schemaWidgets.assets.iconSetNotFound') }}</span>
      <input
        class="rmva-icon-widget__input"
        type="number"
        min="0"
        step="1"
        :value="selectedIndex"
        @input="handleFallbackInput"
      >
    </label>

    <div
      v-if="pickerOpen && !loadFailed"
      ref="popoverElement"
      class="rmva-icon-widget__popover"
      :class="{
        'rmva-icon-widget__popover--up': pickerOpensUp,
        'rmva-icon-widget__popover--align-right': pickerAlignsRight
      }"
      :style="{ '--rmva-icon-popover-max-height': `${pickerMaxHeight}px` }"
      role="dialog"
      :aria-label="$t('schemaWidgets.assets.iconPickerTitle')"
    >
      <div class="rmva-icon-widget__popover-header">
        <span>{{ $t('schemaWidgets.assets.iconPickerTitle') }}</span>
        <span class="rmva-icon-widget__source">{{ iconSetUrl }}</span>
      </div>
      <div
        class="rmva-icon-widget__grid"
        role="grid"
      >
        <button
          v-for="index in iconCount"
          :key="index - 1"
          type="button"
          class="rmva-icon-widget__cell"
          :class="{ 'rmva-icon-widget__cell--selected': selectedIndex === index - 1 }"
          :data-icon-index="index - 1"
          :aria-label="`#${index - 1}`"
          @click="chooseIcon(index - 1)"
        >
          <canvas
            :ref="(el) => setCellCanvas(el, index - 1)"
            :width="CELL_SIZE"
            :height="CELL_SIZE"
          />
          <span class="rmva-icon-widget__cell-index">{{ index - 1 }}</span>
        </button>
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
.rmva-icon-widget {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-icon-widget__trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-text-strong, #e6edf3);
  padding: 6px 10px 6px 6px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.rmva-icon-widget__trigger:hover:not(:disabled),
.rmva-icon-widget__trigger:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-icon-widget__trigger:disabled {
  cursor: default;
  opacity: 0.78;
}

.rmva-icon-widget__preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
}

.rmva-icon-widget__preview canvas,
.rmva-icon-widget__cell canvas {
  display: block;
  image-rendering: pixelated;
}

.rmva-icon-widget__caption {
  color: var(--medot-accent, #58a6ff);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
}

.rmva-icon-widget__fallback {
  display: grid;
  gap: 6px;
}

.rmva-icon-widget__missing {
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-icon-widget__input {
  width: 112px;
  box-sizing: border-box;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
}

.rmva-icon-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-icon-widget__popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 40;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  width: min(430px, 88vw);
  max-height: var(--rmva-icon-popover-max-height, 360px);
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  box-shadow: none;
  overflow: hidden;
}

.rmva-icon-widget__popover--up {
  top: auto;
  bottom: calc(100% + 8px);
}

.rmva-icon-widget__popover--align-right {
  right: 0;
  left: auto;
}

.rmva-icon-widget__popover-header {
  display: grid;
  gap: 2px;
  border-bottom: 1px solid var(--medot-border, #30363d);
  background: var(--medot-raised, #21262d);
  padding: 10px 12px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 700;
}

.rmva-icon-widget__source {
  overflow: hidden;
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-icon-widget__grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
  min-height: 0;
  overflow: auto;
  padding: 10px;
}

.rmva-icon-widget__cell {
  display: grid;
  justify-items: center;
  gap: 3px;
  min-width: 0;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-muted, #8b949e);
  padding: 5px 3px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.rmva-icon-widget__cell:hover,
.rmva-icon-widget__cell:focus-visible,
.rmva-icon-widget__cell--selected {
  border-color: var(--medot-accent, #58a6ff);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
}

.rmva-icon-widget__cell--selected {
  box-shadow: inset 0 0 0 1px rgb(var(--medot-accent-rgb, 88 166 255) / 0.45);
}

.rmva-icon-widget__cell-index {
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
}
</style>
