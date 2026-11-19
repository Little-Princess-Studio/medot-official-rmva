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
  (e: 'update:modelValue', v: string): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const preview = useImagePreview();

const pickerOpen = ref(false);
const previewUrl = ref('');
const names = ref<string[]>([]);
let resolveGeneration = 0;
let namesGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);
const animationName = computed<string>(() => typeof props.modelValue === 'string' ? props.modelValue : '');

const loadNames = async (): Promise<void> => {
  const generation = namesGeneration + 1;
  namesGeneration = generation;
  const nextNames = await listGraphicNames('Animations', graphicsDir.value, rtpPath.value);
  if (generation !== namesGeneration) return;
  names.value = nextNames;
};

const resolvePreview = async (): Promise<void> => {
  const generation = resolveGeneration + 1;
  resolveGeneration = generation;
  if (animationName.value.length === 0) {
    previewUrl.value = '';
    return;
  }
  const url = await resolveGraphicUrl(animationName.value, 'Animations', graphicsDir.value, rtpPath.value);
  if (generation !== resolveGeneration) return;
  previewUrl.value = url ?? '';
};

const togglePicker = async (): Promise<void> => {
  pickerOpen.value = !pickerOpen.value;
  if (pickerOpen.value) await loadNames();
};

const closePicker = (): void => {
  pickerOpen.value = false;
};

const openFullSize = (): void => {
  preview.open(previewUrl.value, animationName.value);
};

const chooseName = (name: string): void => {
  emit('update:modelValue', name);
  pickerOpen.value = false;
};

watch([animationName, graphicsDir, rtpPath], () => {
  void resolvePreview();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadNames();
}, { immediate: true });
</script>

<template>
  <div
    class="rmva-animation-widget"
    :data-field="field.name"
    @keydown.esc.stop.prevent="closePicker"
  >
    <button
      type="button"
      class="rmva-animation-widget__trigger"
      :aria-expanded="pickerOpen"
      :aria-label="$t('schemaWidgets.assets.chooseAnimation')"
      @click="togglePicker"
    >
      <span
        class="rmva-animation-widget__preview"
        :title="$t('schemaWidgets.assets.viewFullSize')"
        @contextmenu.prevent.stop="openFullSize"
      >
        <img
          v-if="previewUrl"
          :src="previewUrl"
          :alt="animationName"
        >
        <span
          v-else
          class="rmva-animation-widget__empty"
        >{{ $t('common.none') }}</span>
      </span>
      <span
        class="rmva-animation-widget__name"
        :class="{ 'rmva-animation-widget__name--empty': !animationName }"
      >
        {{ animationName || $t('common.none') }}
      </span>
      <span
        class="rmva-animation-widget__change"
        aria-hidden="true"
      >{{ $t('schemaWidgets.assets.change') }}</span>
    </button>

    <div
      v-if="pickerOpen"
      class="rmva-animation-widget__picker"
      role="dialog"
      :aria-label="$t('schemaWidgets.assets.animationPickerTitle')"
    >
      <button
        type="button"
        class="rmva-animation-widget__picker-option rmva-animation-widget__picker-option--none"
        @click="chooseName('')"
      >
        {{ $t('common.none') }}
      </button>
      <button
        v-for="name in names"
        :key="name"
        type="button"
        class="rmva-animation-widget__picker-option"
        :class="{ 'rmva-animation-widget__picker-option--selected': animationName === name }"
        @click="chooseName(name)"
      >
        {{ name }}
      </button>
      <p
        v-if="names.length === 0"
        class="rmva-animation-widget__picker-empty"
      >
        {{ $t('schemaWidgets.assets.noGraphicsFound') }}
      </p>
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
.rmva-animation-widget {
  position: relative;
  display: inline-grid;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-animation-widget__trigger {
  display: grid;
  width: min(224px, 100%);
  gap: 8px;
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

.rmva-animation-widget__trigger:hover,
.rmva-animation-widget__trigger:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-animation-widget__trigger:hover .rmva-animation-widget__preview,
.rmva-animation-widget__trigger:focus-visible .rmva-animation-widget__preview {
  border-color: rgb(var(--medot-accent-rgb, 88 166 255) / 0.7);
}

.rmva-animation-widget__preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 96px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  overflow: hidden;
}

.rmva-animation-widget__preview:has(img) {
  cursor: zoom-in;
}

.rmva-animation-widget__preview img {
  display: block;
  max-width: 200px;
  max-height: 132px;
  object-fit: contain;
  image-rendering: pixelated;
}

.rmva-animation-widget__empty,
.rmva-animation-widget__picker-empty {
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-animation-widget__name {
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-animation-widget__name--empty {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-animation-widget__change {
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

.rmva-animation-widget__picker {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 40;
  display: grid;
  width: min(280px, 84vw);
  max-height: 280px;
  overflow: auto;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  box-shadow: none;
  padding: 6px;
}

.rmva-animation-widget__picker-option {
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

.rmva-animation-widget__picker-option:hover,
.rmva-animation-widget__picker-option:focus-visible,
.rmva-animation-widget__picker-option--selected {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
}

.rmva-animation-widget__picker-option--none {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-animation-widget__picker-empty {
  margin: 6px 10px;
}
</style>
