<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { listGraphicNames, resolveGraphicUrl } from '../../graphicResolver';
import RmvaImagePreviewModal from './RmvaImagePreviewModal.vue';
import { useImagePreview } from './useImagePreview';

/**
 * Picker + preview for a battler graphic name (RPG::Enemy#@battler_name and
 * RPG::System#@battler_name). Battlers are single full images in
 * `Graphics/Battlers/<name>.png` (variable size, not a sprite sheet), so this
 * shows the whole image scaled to fit, with a name picker and a right-click
 * full-size modal — mirroring the animation widget. NOTE: RPG::Actor has no
 * battler graphic in VX Ace (front-view battle), so actors never use this.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: string): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const preview = useImagePreview();
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
const hue = computed(() => Number(rowContext?.row.value.battlerHue ?? 0));
const updateHue = (event: Event): void => {
  if (event.target instanceof HTMLInputElement) rowContext?.setField('battlerHue', Number(event.target.value));
};

const pickerOpen = ref(false);
const previewUrl = ref('');
const names = ref<string[]>([]);
let resolveGeneration = 0;
let namesGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);
const battlerName = computed<string>(() => (typeof props.modelValue === 'string' ? props.modelValue : ''));

const loadNames = async (): Promise<void> => {
  const generation = namesGeneration + 1;
  namesGeneration = generation;
  const nextNames = await listGraphicNames('Battlers', graphicsDir.value, rtpPath.value);
  if (generation !== namesGeneration) return;
  names.value = nextNames;
};

const resolvePreview = async (): Promise<void> => {
  const generation = resolveGeneration + 1;
  resolveGeneration = generation;
  if (battlerName.value.length === 0) {
    previewUrl.value = '';
    return;
  }
  const url = await resolveGraphicUrl(battlerName.value, 'Battlers', graphicsDir.value, rtpPath.value);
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
  preview.open(previewUrl.value, battlerName.value);
};

const chooseName = (name: string): void => {
  emit('update:modelValue', name);
  pickerOpen.value = false;
};

watch([battlerName, graphicsDir, rtpPath], () => {
  void resolvePreview();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadNames();
}, { immediate: true });
</script>

<template>
  <div
    class="rmva-battler-widget"
    :data-field="field.name"
    @keydown.esc.stop.prevent="closePicker"
  >
    <button
      type="button"
      class="rmva-battler-widget__trigger"
      :aria-expanded="pickerOpen"
      :aria-label="$t('schemaWidgets.assets.chooseBattler')"
      @click="togglePicker"
    >
      <span
        class="rmva-battler-widget__preview"
        :title="$t('schemaWidgets.assets.viewFullSize')"
        @contextmenu.prevent.stop="openFullSize"
      >
        <img
          v-if="previewUrl"
          :src="previewUrl"
          :alt="battlerName"
          :style="{ filter: `hue-rotate(${hue}deg)` }"
        >
        <span
          v-else
          class="rmva-battler-widget__empty"
        >{{ $t('common.none') }}</span>
      </span>
      <span
        class="rmva-battler-widget__name"
        :class="{ 'rmva-battler-widget__name--empty': !battlerName }"
      >
        {{ battlerName || $t('common.none') }}
      </span>
      <span
        class="rmva-battler-widget__change"
        aria-hidden="true"
      >{{ $t('schemaWidgets.assets.change') }}</span>
    </button>

    <label class="rmva-battler-widget__hue">
      <span>{{ i18n.global.locale.value === 'zh-CN' ? '战斗图色相' : 'Battler hue' }} {{ hue }}°</span>
      <input
        type="range"
        min="0"
        max="360"
        :value="hue"
        @input="updateHue"
      >
    </label>
    <div
      v-if="pickerOpen"
      class="rmva-battler-widget__picker"
      role="dialog"
      :aria-label="$t('schemaWidgets.assets.battlerPickerTitle')"
    >
      <button
        type="button"
        class="rmva-battler-widget__picker-option rmva-battler-widget__picker-option--none"
        @click="chooseName('')"
      >
        {{ $t('common.none') }}
      </button>
      <button
        v-for="name in names"
        :key="name"
        type="button"
        class="rmva-battler-widget__picker-option"
        :class="{ 'rmva-battler-widget__picker-option--selected': battlerName === name }"
        @click="chooseName(name)"
      >
        {{ name }}
      </button>
      <p
        v-if="names.length === 0"
        class="rmva-battler-widget__picker-empty"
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
.rmva-battler-widget__hue { display: flex; flex-direction: column; gap: 6px; color: var(--medot-muted, #8b949e); width: min(100%,480px); margin-inline: auto; }
.rmva-battler-widget__hue input { width: 100%; accent-color: var(--medot-accent, #58a6ff); }
.rmva-battler-widget {
  position: relative;
  display: inline-grid;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-battler-widget__trigger {
  width: min(100%, 480px);
  margin-inline: auto;
  display: grid;
  box-sizing: border-box;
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

.rmva-battler-widget__trigger:hover,
.rmva-battler-widget__trigger:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-battler-widget__trigger:hover .rmva-battler-widget__preview,
.rmva-battler-widget__trigger:focus-visible .rmva-battler-widget__preview {
  border-color: rgb(var(--medot-accent-rgb, 88 166 255) / 0.7);
}

.rmva-battler-widget__preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  overflow: hidden;
}

.rmva-battler-widget__preview:has(img) {
  cursor: zoom-in;
}

.rmva-battler-widget__preview img {
  display: block;
  max-width: min(320px, 100%);
  max-height: 280px;
  object-fit: contain;
  image-rendering: pixelated;
}

.rmva-battler-widget__empty,
.rmva-battler-widget__picker-empty {
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-battler-widget__name {
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-battler-widget__name--empty {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-battler-widget__change {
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

.rmva-battler-widget__picker {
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

.rmva-battler-widget__picker-option {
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

.rmva-battler-widget__picker-option:hover,
.rmva-battler-widget__picker-option:focus-visible,
.rmva-battler-widget__picker-option--selected {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
}

.rmva-battler-widget__picker-option--none {
  color: var(--medot-muted, #8b949e);
  font-style: italic;
}

.rmva-battler-widget__picker-empty {
  margin: 6px 10px;
}
</style>
