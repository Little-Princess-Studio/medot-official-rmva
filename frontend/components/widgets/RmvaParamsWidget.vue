<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { PARAM_LABEL } from '../../database/rmvaCodes';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

interface ParamRow {
  index: number;
  label: string;
  value: number;
}

const PARAM_COUNT = PARAM_LABEL.length;

const params = computed<number[]>(() => {
  const source = Array.isArray(props.modelValue) ? props.modelValue : [];
  const result: number[] = [];
  for (let index = 0; index < PARAM_COUNT; index += 1) {
    const value = source[index];
    result.push(typeof value === 'number' && Number.isFinite(value) ? value : 0);
  }
  return result;
});

const rows = computed<ParamRow[]>(() => {
  return PARAM_LABEL.map((label, index) => ({ index, label, value: params.value[index] ?? 0 }));
});

const handleInput = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  const value = Number(target.value);
  if (!Number.isFinite(value)) return;

  const next = params.value.map((item, currentIndex) => currentIndex === index ? value : item);
  emit('update:modelValue', next);
};
</script>

<template>
  <div
    class="rmva-params-widget"
    :data-field="field.name"
  >
    <div
      v-if="rows.length > 0"
      class="rmva-params-widget__grid"
    >
      <div
        v-for="row in rows"
        :key="row.label"
        class="rmva-params-widget__cell"
      >
        <span class="rmva-params-widget__label">{{ row.label }}</span>
        <span class="rmva-params-widget__value">{{ row.value }}</span>
        <input
          class="rmva-params-widget__input"
          type="number"
          step="1"
          :data-param-index="row.index"
          :value="row.value"
          @input="handleInput(row.index, $event)"
        >
      </div>
    </div>
    <p
      v-else
      class="rmva-params-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-params-widget {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-params-widget__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.rmva-params-widget__cell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
}

.rmva-params-widget__label {
  color: var(--medot-muted, #8b949e);
}

.rmva-params-widget__value {
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 600;
}

.rmva-params-widget__input {
  grid-column: 1 / -1;
  width: 100%;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-params-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-params-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}
</style>
