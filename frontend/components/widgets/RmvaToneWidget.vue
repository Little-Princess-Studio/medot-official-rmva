<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

interface ToneValue {
  red: number;
  green: number;
  blue: number;
  gray: number;
}

const isToneValue = (value: unknown): value is ToneValue => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return 'red' in value && 'green' in value && 'blue' in value && 'gray' in value &&
    typeof value.red === 'number' && typeof value.green === 'number' && typeof value.blue === 'number' && typeof value.gray === 'number';
};

const clampChannel = (value: number): number => Math.min(255, Math.max(0, Math.round(value)));

const tone = computed<ToneValue | undefined>(() => isToneValue(props.modelValue) ? props.modelValue : undefined);
const swatchColor = computed<string>(() => {
  if (!tone.value) return 'rgb(0, 0, 0)';
  return `rgb(${clampChannel(tone.value.red)}, ${clampChannel(tone.value.green)}, ${clampChannel(tone.value.blue)})`;
});

const handleInput = (channel: keyof ToneValue, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  const value = Number(target.value);
  if (!Number.isFinite(value)) return;

  const current = tone.value;
  if (!current) return;

  emit('update:modelValue', { ...current, [channel]: value });
};
</script>

<template>
  <div
    class="rmva-tone-widget"
    :data-field="field.name"
  >
    <template v-if="tone">
      <div class="rmva-tone-widget__display">
        <span
          class="rmva-tone-widget__swatch"
          :style="{ background: swatchColor }"
        />
        <span class="rmva-tone-widget__chip">R {{ tone.red }}</span>
        <span class="rmva-tone-widget__chip">G {{ tone.green }}</span>
        <span class="rmva-tone-widget__chip">B {{ tone.blue }}</span>
        <span class="rmva-tone-widget__chip rmva-tone-widget__chip--muted">Gray {{ tone.gray }}</span>
      </div>
      <div class="rmva-tone-widget__controls">
        <label class="rmva-tone-widget__field">
          <span class="rmva-tone-widget__label">R</span>
          <input
            class="rmva-tone-widget__input"
            data-channel="red"
            type="number"
            min="-255"
            max="255"
            step="1"
            :value="tone.red"
            @input="handleInput('red', $event)"
          >
        </label>
        <label class="rmva-tone-widget__field">
          <span class="rmva-tone-widget__label">G</span>
          <input
            class="rmva-tone-widget__input"
            data-channel="green"
            type="number"
            min="-255"
            max="255"
            step="1"
            :value="tone.green"
            @input="handleInput('green', $event)"
          >
        </label>
        <label class="rmva-tone-widget__field">
          <span class="rmva-tone-widget__label">B</span>
          <input
            class="rmva-tone-widget__input"
            data-channel="blue"
            type="number"
            min="-255"
            max="255"
            step="1"
            :value="tone.blue"
            @input="handleInput('blue', $event)"
          >
        </label>
        <label class="rmva-tone-widget__field">
          <span class="rmva-tone-widget__label">Gray</span>
          <input
            class="rmva-tone-widget__input"
            data-channel="gray"
            type="number"
            min="-255"
            max="255"
            step="1"
            :value="tone.gray"
            @input="handleInput('gray', $event)"
          >
        </label>
      </div>
    </template>
    <p
      v-else
      class="rmva-tone-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-tone-widget {
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-tone-widget__display {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rmva-tone-widget__swatch {
  width: 24px;
  height: 24px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  box-shadow: inset 0 0 0 1px rgba(230, 237, 243, 0.08);
}

.rmva-tone-widget__chip {
  display: inline-flex;
  align-items: center;
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.rmva-tone-widget__chip--muted {
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
}

.rmva-tone-widget__controls {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.rmva-tone-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rmva-tone-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.rmva-tone-widget__input {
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

.rmva-tone-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-tone-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}
</style>
