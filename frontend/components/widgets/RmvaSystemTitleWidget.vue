<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { listGraphicNames, resolveGraphicUrl } from '../../graphicResolver';


const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
const localized = (en: string, zh: string): string => i18n.global.locale.value === 'zh-CN' ? zh : en;


const draftTitle1 = ref('');
const draftTitle2 = ref('');
const draftDrawTitle = ref(true);
const title1Names = ref<string[]>([]);
const title2Names = ref<string[]>([]);
const title1Url = ref('');
const title2Url = ref('');
let previewGeneration = 0;
let draftGeneration = 0;

const graphicsDir = computed<string>(() => store.project.assetConfig.tilesetsDir);
const rtpPath = computed<string | undefined>(() => store.project.rtpPath);

const readRow = (key: string): unknown => rowContext?.row.value[key];
const title1Name = computed<string>(() => typeof props.modelValue === 'string' ? props.modelValue : '');
const title2Name = computed<string>(() => typeof readRow('title2Name') === 'string' ? readRow('title2Name') as string : '');
const optDrawTitle = computed<boolean>(() => readRow('optDrawTitle') === true);
const gameTitle = computed<string>(() => typeof readRow('gameTitle') === 'string' ? readRow('gameTitle') as string : '');

const activeTitle1 = title1Name;
const activeTitle2 = title2Name;

const resolvePreview = async (): Promise<void> => {
  const generation = ++previewGeneration;
  const [first, second] = await Promise.all([
    resolveGraphicUrl(activeTitle1.value, 'Titles1', graphicsDir.value, rtpPath.value),
    resolveGraphicUrl(activeTitle2.value, 'Titles2', graphicsDir.value, rtpPath.value)
  ]);
  if (generation !== previewGeneration) return;
  title1Url.value = first ?? '';
  title2Url.value = second ?? '';
};

const loadNames = async (): Promise<void> => {
  const generation = ++draftGeneration;
  const [first, second] = await Promise.all([
    listGraphicNames('Titles1', graphicsDir.value, rtpPath.value),
    listGraphicNames('Titles2', graphicsDir.value, rtpPath.value)
  ]);
  if (generation !== draftGeneration) return;
  title1Names.value = first;
  title2Names.value = second;
};







const setDraft1 = (event: Event): void => {
  if (event.target instanceof HTMLSelectElement) {
    draftTitle1.value = event.target.value;
    if (rowContext) rowContext.setField('title1Name', draftTitle1.value);
    else emit('update:modelValue', draftTitle1.value);
  }
};

const setDraft2 = (event: Event): void => {
  if (event.target instanceof HTMLSelectElement) { draftTitle2.value = event.target.value; rowContext?.setField('title2Name', draftTitle2.value); }
};

const setDraftDrawTitle = (event: Event): void => {
  if (event.target instanceof HTMLInputElement) { draftDrawTitle.value = event.target.checked; rowContext?.setField('optDrawTitle', draftDrawTitle.value); }
};

watch([activeTitle1, activeTitle2, graphicsDir, rtpPath], () => {
  void resolvePreview();
}, { immediate: true });

watch([graphicsDir, rtpPath], () => {
  void loadNames();
}, { immediate: true });
watch([title1Name, title2Name, optDrawTitle], () => { draftTitle1.value = title1Name.value; draftTitle2.value = title2Name.value; draftDrawTitle.value = optDrawTitle.value; }, { immediate: true });
</script>
<template>
  <div
    class="rmva-system-widget rmva-system-title"
    :data-field="field.name"
  >
    <div class="rmva-system-title__body">
      <div class="rmva-system-title__preview">
        <img
          v-if="title1Url"
          :src="title1Url"
          alt=""
          class="rmva-system-title__layer"
        >
        <img
          v-if="title2Url"
          :src="title2Url"
          alt=""
          class="rmva-system-title__layer"
        >
        <span
          v-if="draftDrawTitle && gameTitle"
          class="rmva-system-title__game-title"
        >{{ gameTitle }}</span>
        <span
          v-if="!title1Url && !title2Url"
          class="rmva-system-title__empty"
        >{{ $t('common.none') }}</span>
      </div>
      <label class="rmva-system-title__field">
        <span class="rmva-system-title__label">{{ localized('Title 1 (background)', '标题1（背景）') }}</span>
        <select
          class="rmva-system-title__control"
          data-title-layer="title1"
          :value="draftTitle1"
          @change="setDraft1"
        >
          <option value="">
            {{ $t('common.none') }}
          </option>
          <option
            v-if="draftTitle1 && !title1Names.includes(draftTitle1)"
            :value="draftTitle1"
          >
            {{ localized('Missing', '未找到') }}: {{ draftTitle1 }}
          </option>
          <option
            v-for="name in title1Names"
            :key="name"
            :value="name"
          >
            {{ name }}
          </option>
        </select>
      </label>
      <label class="rmva-system-title__field">
        <span class="rmva-system-title__label">{{ localized('Title 2 (foreground)', '标题2（前景）') }}</span>
        <select
          class="rmva-system-title__control"
          data-title-layer="title2"
          :value="draftTitle2"
          @change="setDraft2"
        >
          <option value="">
            {{ $t('common.none') }}
          </option>
          <option
            v-if="draftTitle2 && !title2Names.includes(draftTitle2)"
            :value="draftTitle2"
          >
            {{ localized('Missing', '未找到') }}: {{ draftTitle2 }}
          </option>
          <option
            v-for="name in title2Names"
            :key="name"
            :value="name"
          >
            {{ name }}
          </option>
        </select>
      </label>
      <label class="rmva-system-title__check">
        <input
          type="checkbox"
          data-title-layer="drawTitle"
          :checked="draftDrawTitle"
          @change="setDraftDrawTitle"
        >
        <span>{{ localized('Draw game title', '绘制游戏标题') }}</span>
      </label>
      <p class="rmva-system-title__hint">
        {{ localized('The game title text comes from the Game Title field.', '游戏标题文字来自“游戏标题”字段。') }}
      </p>
    </div>
  </div>
</template>
<style scoped>
.rmva-system-title__body { max-width: 960px; width: 100%; box-sizing: border-box; }

.rmva-system-title {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-system-title__trigger {
  display: grid;
  grid-template-columns: minmax(160px, 272px) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.rmva-system-title__trigger:hover,
.rmva-system-title__trigger:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
}

.rmva-system-title__stage,
.rmva-system-title__preview {
  position: relative;
  display: block;
  aspect-ratio: 544 / 416;
  overflow: hidden;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
}

.rmva-system-title__layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}

.rmva-system-title__game-title {
  position: absolute;
  top: 8%;
  left: 50%;
  max-width: 92%;
  transform: translateX(-50%);
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
  overflow-wrap: anywhere;
}

.rmva-system-title__empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-style: italic;
}

.rmva-system-title__summary {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.rmva-system-title__name {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-system-title__meta {
  overflow: hidden;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-system-title__change {
  grid-column: 1 / -1;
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

.rmva-system-title__overlay {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(1, 4, 9, 0.72);
  padding: 16px;
}

.rmva-system-title__dialog {
  display: flex;
  flex-direction: column;
  width: min(680px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  box-shadow: none;
  overflow: hidden;
}

.rmva-system-title__header,
.rmva-system-title__footer {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
}

.rmva-system-title__footer {
  justify-content: flex-end;
}

.rmva-system-title__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow: auto;
  padding: 0 16px 16px;
}

.rmva-system-title__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rmva-system-title__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.rmva-system-title__control {
  min-height: 32px;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 6px 8px;
  font: inherit;
  outline: none;
}

.rmva-system-title__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-system-title__check {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rmva-system-title__check input {
  width: 16px;
  height: 16px;
  accent-color: var(--medot-accent, #58a6ff);
}

.rmva-system-title__hint {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
}

.rmva-system-title__dialog button {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  padding: 6px 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.rmva-system-title__dialog button:hover,
.rmva-system-title__dialog button:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-system-title__apply {
  border-color: rgb(var(--medot-accent-rgb, 88 166 255) / 0.45) !important;
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12) !important;
  color: var(--medot-accent, #58a6ff) !important;
}

@media (max-width: 760px) {
  .rmva-system-title__trigger {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
