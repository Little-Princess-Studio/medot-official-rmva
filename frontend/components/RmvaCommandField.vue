<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import type { CommandField } from '../database/commandEditing/types';
import RmvaCommandReference from './RmvaCommandReference.vue';
import RmvaCommandResource from './RmvaCommandResource.vue';
import RmvaCommandObject from './RmvaCommandObject.vue';
import RmvaRubyEditor from './RmvaRubyEditor.vue';
const props = defineProps<{ field: CommandField; modelValue: unknown; parameters: readonly unknown[]; labels?: readonly string[]; troopId?: number; ruby?: boolean }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void; (event: 'update:parameter', index: number, value: unknown): void }>();
const selectionValue = (): unknown => props.modelValue && typeof props.modelValue === 'object' && '__symbol' in props.modelValue ? props.modelValue.__symbol : props.modelValue;
function input(event: Event): void {
  if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) return;
  emit('update:modelValue', props.field.kind === 'number' ? Number(event.target.value) : event.target.value);
}
function select(event: Event): void {
  if (!(event.target instanceof HTMLSelectElement) || props.field.kind !== 'select') return;
  const value = event.target.value;
  const option = props.field.options.find(option => String(option.value) === value);
  if (option) emit('update:modelValue', props.modelValue && typeof props.modelValue === 'object' && '__symbol' in props.modelValue ? { ...props.modelValue, __symbol: option.value } : option.value);
}
</script>

<template>
  <div class="command-field">
    <label>{{ field.label }}</label>
    <div class="command-field__control">
      <template v-if="field.kind === 'number'">
        <input
          type="number"
          :aria-label="field.label"
          :value="Number(modelValue ?? 0)"
          :min="field.min"
          :max="field.max"
          :step="field.step ?? 1"
          @input="input"
        >
        <span v-if="field.unit">{{ field.unit }}</span>
      </template>
      <RmvaRubyEditor
        v-else-if="ruby && field.kind === 'text'"
        :model-value="String(modelValue ?? '')"
        :label="field.label"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <textarea
        v-else-if="field.kind === 'text' && field.multiline"
        :aria-label="field.label"
        :value="String(modelValue ?? '')"
        rows="4"
        @input="input"
      />
      <input
        v-else-if="field.kind === 'text'"
        type="text"
        :aria-label="field.label"
        :value="String(modelValue ?? '')"
        @input="input"
      >
      <select
        v-else-if="field.kind === 'select'"
        :aria-label="field.label"
        :value="String(selectionValue())"
        @change="select"
      >
        <option
          v-if="!field.options.some(option => option.value === selectionValue())"
          :value="String(selectionValue())"
        >
          {{ localized('Unknown', '未知值') }}：{{ modelValue }}
        </option>
        <option
          v-for="option in field.options"
          :key="String(option.value)"
          :value="String(option.value)"
        >
          {{ option.label }}
        </option>
      </select>
      <RmvaCommandReference
        v-else-if="field.kind === 'reference'"
        :source="field.source"
        :specials="field.specials"
        :model-value="modelValue"
        :labels="labels"
        :troop-id="troopId"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <RmvaCommandResource
        v-else-if="field.kind === 'resource'"
        :field="field"
        :model-value="modelValue"
        :index-value="field.indexParameter !== undefined ? parameters[field.indexParameter] : undefined"
        @update:model-value="emit('update:modelValue', $event)"
        @update:index="field.indexParameter !== undefined && emit('update:parameter', field.indexParameter, $event)"
      />
      <RmvaCommandObject
        v-else-if="field.kind === 'tone' || field.kind === 'color' || field.kind === 'audio'"
        :kind="field.kind"
        :directory="field.directory"
        :model-value="modelValue"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <span v-else-if="field.kind === 'readonly'">{{ field.message }}</span>
    </div>
  </div>
</template>

<style scoped>
.command-field { display: grid; grid-template-columns: minmax(100px, 160px) minmax(0, 1fr); gap: 10px; align-items: start; }
label { padding-top: 7px; color: var(--medot-text-strong, #e6edf3); }
.command-field__control { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
input, textarea, select { width: 100%; box-sizing: border-box; min-height: 30px; padding: 6px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
@media (max-width: 600px) { .command-field { grid-template-columns: minmax(0, 1fr); gap: 3px; } }
</style>
