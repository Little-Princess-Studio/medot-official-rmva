<script setup lang="ts">
import { computed } from 'vue';
import type { FieldSchema } from '@core/schema/types';
import { DAMAGE_TYPE_LABEL } from '../../database/rmvaCodes';
import { formatDamage, type RmvaDamage } from '../../database/rmvaFormatters';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const resolver = createRmvaResolver();

interface DamageItem extends RmvaDamage {
  [key: string]: unknown;
}

interface TypeOption {
  value: number;
  label: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const typeOptions = computed<TypeOption[]>(() => Object.entries(DAMAGE_TYPE_LABEL).map(([value, label]) => ({ value: Number(value), label })));

const toDamageItem = (value: unknown): DamageItem => {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    type: typeof base.type === 'number' ? base.type : 0,
    elementId: typeof base.elementId === 'number' ? base.elementId : 0,
    formula: typeof base.formula === 'string' ? base.formula : '',
    variance: typeof base.variance === 'number' ? base.variance : 0,
    critical: typeof base.critical === 'boolean' ? base.critical : false
  };
};

const damage = computed<DamageItem>(() => toDamageItem(props.modelValue));
const line = computed<string>(() => formatDamage(damage.value, resolver));

const updateDamage = (patch: Partial<DamageItem>): void => {
  emit('update:modelValue', { ...damage.value, ...patch });
};

const updateNumber = (key: 'type' | 'elementId' | 'variance', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateDamage({ [key]: next });
};

const updateNumberInput = (key: 'variance', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(key, target.value);
};

const updateType = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  updateNumber('type', target.value);
};

const updateFormula = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateDamage({ formula: target.value });
};

const updateCritical = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateDamage({ critical: target.checked });
};
</script>

<template>
  <div
    class="rmva-damage-widget"
    :data-field="field.name"
  >
    <div class="rmva-damage-widget__summary">
      <span class="rmva-damage-widget__line">{{ line }}</span>
      <span class="rmva-damage-widget__formula">{{ damage.formula.length > 0 ? damage.formula : '0' }}</span>
    </div>
    <label class="rmva-damage-widget__field">
      <span class="rmva-damage-widget__label">Type</span>
      <select
        class="rmva-damage-widget__control"
        data-field-kind="type"
        :value="damage.type"
        @change="updateType"
      >
        <option
          v-if="DAMAGE_TYPE_LABEL[damage.type] === undefined"
          :value="damage.type"
        >#{{ damage.type }}</option>
        <option
          v-for="option in typeOptions"
          :key="option.value"
          :value="option.value"
        >{{ option.label }}</option>
      </select>
    </label>
    <label class="rmva-damage-widget__field">
      <span class="rmva-damage-widget__label">Element</span>
      <RmvaRefSelect
        :system-field="'elements'"
        :model-value="damage.elementId"
        allow-none
        data-field-kind="elementId"
        @update:model-value="(id) => updateDamage({ elementId: id })"
      />
    </label>
    <label class="rmva-damage-widget__field rmva-damage-widget__field--formula">
      <span class="rmva-damage-widget__label">Formula</span>
      <input
        class="rmva-damage-widget__control rmva-damage-widget__control--mono"
        type="text"
        autocomplete="off"
        data-field-kind="formula"
        :value="damage.formula"
        @input="updateFormula"
      >
    </label>
    <label class="rmva-damage-widget__field">
      <span class="rmva-damage-widget__label">Variance</span>
      <input
        class="rmva-damage-widget__control"
        type="number"
        step="1"
        data-field-kind="variance"
        :value="damage.variance"
        @input="updateNumberInput('variance', $event)"
      >
    </label>
    <label class="rmva-damage-widget__check-field">
      <input
        class="rmva-damage-widget__checkbox"
        type="checkbox"
        data-field-kind="critical"
        :checked="damage.critical"
        @change="updateCritical"
      >
      <span>Critical</span>
    </label>
  </div>
</template>

<style scoped>
.rmva-damage-widget {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 10px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-damage-widget__summary {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.rmva-damage-widget__line {
  line-height: 1.5;
}

.rmva-damage-widget__formula {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-success, #3fb950);
  padding: 3px 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.rmva-damage-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rmva-damage-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-damage-widget__control {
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

.rmva-damage-widget__control--mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.rmva-damage-widget__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-damage-widget__check-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 600;
}

.rmva-damage-widget__checkbox {
  width: 16px;
  height: 16px;
  accent-color: var(--medot-accent, #58a6ff);
}

@container database-field (max-width: 420px) {
  .rmva-damage-widget {
    grid-template-columns: 1fr;
  }
}
</style>
