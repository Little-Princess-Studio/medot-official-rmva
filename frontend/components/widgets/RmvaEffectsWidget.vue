<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { EFFECT_CODE_LABEL } from '../../database/rmvaCodes';
import {
  defaultEffect,
  effectSpec,
  type DataIdSource,
  type ValueKind
} from '../../database/rmvaEditDescriptors';
import { formatEffect, type RmvaEffect } from '../../database/rmvaFormatters';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const resolver = createRmvaResolver();

interface EffectItem extends RmvaEffect {
  [key: string]: unknown;
}

interface EffectRowView {
  item: EffectItem;
  line: string;
  spec: ReturnType<typeof effectSpec>;
  isUnknownCode: boolean;
}

interface CodeOption {
  value: number;
  label: string;
}

const valueHint: Record<ValueKind, string> = {
  multiplier: '× (1=100%)',
  probability: '0-1',
  additiveRate: '0.1=+10%',
  signedInt: '±',
  rawNumber: 'value',
  turns: 'turns',
  unused: ''
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const codeOptions = computed<CodeOption[]>(() => Object.entries(EFFECT_CODE_LABEL).map(([value, label]) => ({ value: Number(value), label })));
const items = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);

const isKnownEffectCode = (code: number): boolean => EFFECT_CODE_LABEL[code] !== undefined;

const toEffectItem = (value: unknown): EffectItem => {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    code: typeof base.code === 'number' ? base.code : 0,
    dataId: typeof base.dataId === 'number' ? base.dataId : 0,
    value1: typeof base.value1 === 'number' ? base.value1 : 0,
    value2: typeof base.value2 === 'number' ? base.value2 : 0
  };
};

const rows = computed<EffectRowView[]>(() => items.value.map((item) => {
  const effect = toEffectItem(item);
  return {
    item: effect,
    line: formatEffect(effect, resolver),
    spec: effectSpec(effect.code),
    isUnknownCode: !isKnownEffectCode(effect.code)
  };
}));

const addRow = (): void => {
  emit('update:modelValue', [...items.value, defaultEffect(11)]);
};

const removeRow = (index: number): void => {
  emit('update:modelValue', items.value.filter((_, i) => i !== index));
};

const updateRow = (index: number, patch: Partial<EffectItem>): void => {
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...toEffectItem(item), ...patch } : item));
};

const updateCode = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const code = Number(target.value);
  if (!Number.isFinite(code)) return;
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...toEffectItem(item), ...defaultEffect(code) } : item));
};

const updateNumber = (index: number, key: 'dataId' | 'value1' | 'value2', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateRow(index, { [key]: next });
};

const updateNumberInput = (index: number, key: 'dataId' | 'value1' | 'value2', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(index, key, target.value);
};

const updateIndexSelect = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  updateNumber(index, 'dataId', target.value);
};

const sourceHasOptions = (source: DataIdSource): boolean => source.kind === 'table' || source.kind === 'system' || source.kind === 'index';
</script>

<template>
  <div
    class="rmva-effects-widget"
    :data-field="field.name"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="rmva-effects-widget__row"
      :data-row-index="index"
    >
      <div class="rmva-effects-widget__summary">
        <span class="rmva-effects-widget__chip">{{ row.line }}</span>
      </div>
      <label class="rmva-effects-widget__field">
        <span class="rmva-effects-widget__label">Code</span>
        <select
          class="rmva-effects-widget__control"
          data-field-kind="code"
          :data-row-index="index"
          :value="row.item.code"
          @change="updateCode(index, $event)"
        >
          <option
            v-if="row.isUnknownCode"
            :value="row.item.code"
          >#{{ row.item.code }}</option>
          <option
            v-for="option in codeOptions"
            :key="option.value"
            :value="option.value"
          >{{ option.label }}</option>
        </select>
      </label>
      <label
        v-if="row.spec.dataId.kind === 'table' && row.spec.dataId.table"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Data</span>
        <RmvaRefSelect
          :table="row.spec.dataId.table"
          :model-value="row.item.dataId"
          data-field-kind="dataId"
          :data-row-index="index"
          @update:model-value="(id) => updateRow(index, { dataId: id })"
        />
      </label>
      <label
        v-else-if="row.spec.dataId.kind === 'system' && row.spec.dataId.systemField"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Data</span>
        <RmvaRefSelect
          :system-field="row.spec.dataId.systemField"
          :model-value="row.item.dataId"
          data-field-kind="dataId"
          :data-row-index="index"
          @update:model-value="(id) => updateRow(index, { dataId: id })"
        />
      </label>
      <label
        v-else-if="row.spec.dataId.kind === 'index' && row.spec.dataId.indexLabels"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Data</span>
        <select
          class="rmva-effects-widget__control"
          data-field-kind="dataId"
          :data-row-index="index"
          :value="row.item.dataId"
          @change="updateIndexSelect(index, $event)"
        >
          <option
            v-for="(label, optionIndex) in row.spec.dataId.indexLabels"
            :key="optionIndex"
            :value="optionIndex"
          >{{ label }}</option>
        </select>
      </label>
      <label
        v-else-if="row.isUnknownCode"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Data</span>
        <input
          class="rmva-effects-widget__control"
          type="number"
          step="1"
          data-field-kind="dataId"
          :data-row-index="index"
          :value="row.item.dataId"
          @input="updateNumberInput(index, 'dataId', $event)"
        >
      </label>
      <span
        v-else-if="!sourceHasOptions(row.spec.dataId)"
        class="rmva-effects-widget__spacer"
        aria-hidden="true"
      />
      <label
        v-if="row.spec.value1Kind !== 'unused'"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Value 1 <small>{{ valueHint[row.spec.value1Kind] }}</small></span>
        <input
          class="rmva-effects-widget__control"
          type="number"
          step="any"
          data-field-kind="value1"
          :data-row-index="index"
          :value="row.item.value1"
          @input="updateNumberInput(index, 'value1', $event)"
        >
      </label>
      <label
        v-if="row.spec.value2Kind !== 'unused'"
        class="rmva-effects-widget__field"
      >
        <span class="rmva-effects-widget__label">Value 2 <small>{{ valueHint[row.spec.value2Kind] }}</small></span>
        <input
          class="rmva-effects-widget__control"
          type="number"
          step="any"
          data-field-kind="value2"
          :data-row-index="index"
          :value="row.item.value2"
          @input="updateNumberInput(index, 'value2', $event)"
        >
      </label>
      <button
        type="button"
        class="rmva-effects-widget__button rmva-effects-widget__button--danger"
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        @click="removeRow(index)"
      >
        ×
      </button>
    </div>
    <p
      v-if="items.length === 0"
      class="rmva-effects-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      type="button"
      class="rmva-effects-widget__button rmva-effects-widget__button--add"
      @click="addRow"
    >
      Add effect
    </button>
  </div>
</template>

<style scoped>
.rmva-effects-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-effects-widget__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
}

.rmva-effects-widget__summary {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  display: flex;
  min-width: 0;
}

.rmva-effects-widget__chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.rmva-effects-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rmva-effects-widget__field small {
  color: var(--medot-muted, #8b949e);
  font-size: 10px;
  font-weight: 600;
  text-transform: none;
}

.rmva-effects-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-effects-widget__control {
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

.rmva-effects-widget__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-effects-widget__spacer {
  min-width: 0;
}

.rmva-effects-widget__button {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}

.rmva-effects-widget__button:hover,
.rmva-effects-widget__button:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-effects-widget__button--danger:hover,
.rmva-effects-widget__button--danger:focus-visible {
  border-color: var(--medot-danger, #f85149);
  color: var(--medot-danger, #f85149);
}

.rmva-effects-widget__button--add {
  align-self: flex-start;
}

.rmva-effects-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

@container database-field (max-width: 420px) {
  .rmva-effects-widget__row {
    grid-template-columns: 1fr;
  }

  .rmva-effects-widget__button {
    justify-self: flex-start;
  }
}
.rmva-effects-widget__row { position: relative; padding-right: 38px; }
.rmva-effects-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-effects-widget__button--danger:hover, .rmva-effects-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
