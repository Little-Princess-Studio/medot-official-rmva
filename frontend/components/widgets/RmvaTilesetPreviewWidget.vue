<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { listGraphicNames, resolveGraphicUrl } from '../../graphicResolver';
import RmvaImagePreviewModal from './RmvaImagePreviewModal.vue';
import { useImagePreview } from './useImagePreview';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: string[]): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const preview = useImagePreview();

const SLOT_LABELS = ['A1', 'A2', 'A3', 'A4', 'A5', 'B', 'C', 'D', 'E'] as const;
const SLOT_COUNT = SLOT_LABELS.length;

const pickerSlot = ref<number | null>(null);
const urls = ref<string[]>(Array.from({ length: SLOT_COUNT }, () => ''));
const names = ref<string[]>([]);
let resolveGeneration = 0;
let namesGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);

const slots = computed<string[]>(() => {
  const source = Array.isArray(props.modelValue) ? props.modelValue : [];
  const result: string[] = [];
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const value = source[index];
    result.push(typeof value === 'string' ? value : '');
  }
  return result;
});

const loadNames = async (): Promise<void> => {
  const generation = namesGeneration + 1;
  namesGeneration = generation;
  const nextNames = await listGraphicNames('Tilesets', graphicsDir.value, rtpPath.value);
  if (generation !== namesGeneration) return;
  names.value = nextNames;
};

const resolveUrls = async (): Promise<void> => {
  const generation = resolveGeneration + 1;
  resolveGeneration = generation;
  const currentSlots = slots.value;
  const nextUrls = await Promise.all(currentSlots.map(async (name) => {
    if (name.length === 0) return '';
    return await resolveGraphicUrl(name, 'Tilesets', graphicsDir.value, rtpPath.value) ?? '';
  }));
  if (generation !== resolveGeneration) return;
  urls.value = nextUrls;
};

const openPicker = async (slotIndex: number): Promise<void> => {
  pickerSlot.value = pickerSlot.value === slotIndex ? null : slotIndex;
  if (pickerSlot.value !== null) await loadNames();
};

const closePicker = (): void => {
  pickerSlot.value = null;
};

const chooseName = (slotIndex: number, name: string): void => {
  const next = slots.value.slice();
  next[slotIndex] = name;
  emit('update:modelValue', next);
  pickerSlot.value = null;
};

const openPreview = (slotIndex: number): void => {
  preview.open(urls.value[slotIndex] ?? '', slots.value[slotIndex] ?? '');
};

watch([slots, graphicsDir, rtpPath], () => {
  void resolveUrls();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadNames();
}, { immediate: true });
</script>

<template>
  <div
    class="rmva-tileset-preview"
    :data-field="field.name"
    @keydown.esc.stop.prevent="closePicker"
  >
    <div class="rmva-tileset-preview__grid">
      <div
        v-for="(label, index) in SLOT_LABELS"
        :key="label"
        class="rmva-tileset-preview__slot-wrap"
      >
        <button
          type="button"
          class="rmva-tileset-preview__slot"
          :class="{ 'rmva-tileset-preview__slot--open': pickerSlot === index }"
          :data-slot="index"
          :aria-expanded="pickerSlot === index"
          :aria-label="$t('schemaWidgets.assets.chooseTilesetSlot', { slot: label })"
          @click="openPicker(index)"
        >
          <span class="rmva-tileset-preview__label">{{ label }}</span>
          <span
            class="rmva-tileset-preview__thumb"
            :title="$t('schemaWidgets.assets.viewFullSize')"
            @contextmenu.prevent.stop="openPreview(index)"
          >
            <img
              v-if="urls[index]"
              :src="urls[index]"
              :alt="slots[index]"
            >
            <span
              v-else
              class="rmva-tileset-preview__empty"
            >{{ $t('common.none') }}</span>
          </span>
          <span
            class="rmva-tileset-preview__name"
            :class="{ 'rmva-tileset-preview__name--empty': !slots[index] }"
          >
            {{ slots[index] }}
          </span>
          <span
            class="rmva-tileset-preview__change"
            aria-hidden="true"
          >{{ $t('schemaWidgets.assets.change') }}</span>
        </button>

        <div
          v-if="pickerSlot === index"
          class="rmva-tileset-preview__picker"
          role="dialog"
          :aria-label="$t('schemaWidgets.assets.tilesetPickerTitle')"
        >
          <button
            type="button"
            class="rmva-tileset-preview__picker-option rmva-tileset-preview__picker-option--none"
            @click="chooseName(index, '')"
          >
            {{ $t('common.none') }}
          </button>
          <button
            v-for="name in names"
            :key="name"
            type="button"
            class="rmva-tileset-preview__picker-option"
            :class="{ 'rmva-tileset-preview__picker-option--selected': slots[index] === name }"
            @click="chooseName(index, name)"
          >
            {{ name }}
          </button>
          <p
            v-if="names.length === 0"
            class="rmva-tileset-preview__picker-empty"
          >
            {{ $t('schemaWidgets.assets.noGraphicsFound') }}
          </p>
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
.rmva-tileset-preview {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-tileset-preview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 8px;
}

.rmva-tileset-preview__slot-wrap {
  position: relative;
  min-width: 0;
}

.rmva-tileset-preview__slot {
  display: grid;
  width: 100%;
  min-width: 0;
  gap: 6px;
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

.rmva-tileset-preview__slot:hover,
.rmva-tileset-preview__slot:focus-visible,
.rmva-tileset-preview__slot--open {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-tileset-preview__slot:hover .rmva-tileset-preview__thumb,
.rmva-tileset-preview__slot:focus-visible .rmva-tileset-preview__thumb,
.rmva-tileset-preview__slot--open .rmva-tileset-preview__thumb {
  border-color: rgb(var(--medot-accent-rgb, 88 166 255) / 0.7);
}

.rmva-tileset-preview__label {
  color: var(--medot-accent, #58a6ff);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.rmva-tileset-preview__thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 72px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  overflow: hidden;
}

.rmva-tileset-preview__thumb img {
  display: block;
  max-width: 96px;
  max-height: 72px;
  object-fit: contain;
  image-rendering: pixelated;
}

.rmva-tileset-preview__empty,
.rmva-tileset-preview__picker-empty {
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-tileset-preview__name {
  min-height: 15px;
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-tileset-preview__name--empty {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-tileset-preview__change {
  justify-self: start;
  border: 1px solid rgb(var(--medot-accent-rgb, 88 166 255) / 0.45);
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
}

.rmva-tileset-preview__picker {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 40;
  display: grid;
  width: min(260px, 84vw);
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  box-shadow: none;
  padding: 6px;
}

.rmva-tileset-preview__picker-option {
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

.rmva-tileset-preview__picker-option:hover,
.rmva-tileset-preview__picker-option:focus-visible,
.rmva-tileset-preview__picker-option--selected {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
}

.rmva-tileset-preview__picker-option--none {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-tileset-preview__picker-empty {
  margin: 6px 10px;
}
</style>
