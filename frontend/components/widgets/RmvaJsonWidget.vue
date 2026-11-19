<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { FieldSchema } from '@core/schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const displayValue = computed<string>(() => {
  const value = props.modelValue;
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '';
  }
});

const draft = ref(displayValue.value);
const parseError = ref('');

watch(displayValue, (value) => {
  draft.value = value;
  parseError.value = '';
});

const lineCount = computed<number>(() => {
  const lines = draft.value === '' ? 1 : draft.value.split('\n').length;
  return Math.min(Math.max(lines, 1), 12);
});

const handleInput = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLTextAreaElement)) return;

  draft.value = target.value;
  try {
    const parsed = JSON.parse(target.value);
    parseError.value = '';
    emit('update:modelValue', parsed);
  } catch (error) {
    parseError.value = error instanceof Error ? error.message : 'Invalid JSON';
  }
};
</script>

<template>
  <div
    class="rmva-json-widget"
    :data-field="field.name"
  >
    <textarea
      class="rmva-json-widget__textarea"
      :rows="lineCount"
      spellcheck="false"
      :value="draft"
      :aria-invalid="parseError.length > 0"
      @input="handleInput"
    />
    <p
      v-if="parseError"
      class="rmva-json-widget__error"
    >
      {{ parseError }}
    </p>
  </div>
</template>

<style scoped>
.rmva-json-widget {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rmva-json-widget__textarea {
  width: 100%;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}

.rmva-json-widget__textarea:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-json-widget__error {
  margin: 0;
  color: var(--medot-danger, #f85149);
  font-size: 12px;
  line-height: 1.4;
}
</style>
