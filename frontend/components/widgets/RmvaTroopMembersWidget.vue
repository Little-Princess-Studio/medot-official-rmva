<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '../../../../i18n';
import type { FieldSchema } from '../../../../schema/types';
import { defaultTroopMember } from '../../database/rmvaEditDescriptors';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const resolver = createRmvaResolver();

interface TroopMember {
  enemyId: number;
  x: number;
  y: number;
  hidden: boolean;
  [key: string]: unknown;
}

interface TroopMemberRowView {
  item: TroopMember;
  line: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const toTroopMember = (value: unknown): TroopMember => {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    enemyId: typeof base.enemyId === 'number' ? base.enemyId : 1,
    x: typeof base.x === 'number' ? base.x : 0,
    y: typeof base.y === 'number' ? base.y : 0,
    hidden: typeof base.hidden === 'boolean' ? base.hidden : false
  };
};

const items = computed(() => Array.isArray(props.modelValue) ? props.modelValue : []);

const rows = computed<TroopMemberRowView[]>(() => items.value.map((item) => {
  const member = toTroopMember(item);
  return { item: member, line: `${resolver.name('enemies', member.enemyId)} @ (${member.x}, ${member.y})` };
}));

const addRow = (): void => {
  emit('update:modelValue', [...items.value, defaultTroopMember()]);
};

const removeRow = (index: number): void => {
  emit('update:modelValue', items.value.filter((_, i) => i !== index));
};

const updateRow = (index: number, patch: Partial<TroopMember>): void => {
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...(isRecord(item) ? item : {}), ...patch } : item));
};

const updateNumber = (index: number, key: 'enemyId' | 'x' | 'y', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateRow(index, { [key]: next });
};

const updateNumberInput = (index: number, key: 'enemyId' | 'x' | 'y', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(index, key, target.value);
};

const updateHidden = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateRow(index, { hidden: target.checked });
};
</script>

<template>
  <div
    class="rmva-troop-members-widget"
    :data-field="field.name"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="rmva-troop-members-widget__row"
    >
      <div class="rmva-troop-members-widget__summary">
        <span class="rmva-troop-members-widget__line">{{ row.line }}</span>
        <span
          v-if="row.item.hidden"
          class="rmva-troop-members-widget__tag"
        >hidden</span>
      </div>
      <label class="rmva-troop-members-widget__field rmva-troop-members-widget__field--enemy">
        <span class="rmva-troop-members-widget__label">Enemy</span>
        <RmvaRefSelect
          :table="'enemies'"
          :model-value="row.item.enemyId"
          @update:model-value="(id) => updateRow(index, { enemyId: id })"
        />
      </label>
      <label class="rmva-troop-members-widget__field">
        <span class="rmva-troop-members-widget__label">X</span>
        <input
          class="rmva-troop-members-widget__control"
          type="number"
          step="1"
          :value="row.item.x"
          @input="updateNumberInput(index, 'x', $event)"
        >
      </label>
      <label class="rmva-troop-members-widget__field">
        <span class="rmva-troop-members-widget__label">Y</span>
        <input
          class="rmva-troop-members-widget__control"
          type="number"
          step="1"
          :value="row.item.y"
          @input="updateNumberInput(index, 'y', $event)"
        >
      </label>
      <label class="rmva-troop-members-widget__check-field">
        <input
          class="rmva-troop-members-widget__checkbox"
          type="checkbox"
          :checked="row.item.hidden"
          @change="updateHidden(index, $event)"
        >
        <span>Hidden</span>
      </label>
      <button
        type="button"
        class="rmva-troop-members-widget__button rmva-troop-members-widget__button--danger"
        @click="removeRow(index)"
      >
        Remove
      </button>
    </div>
    <p
      v-if="items.length === 0"
      class="rmva-troop-members-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      type="button"
      class="rmva-troop-members-widget__button rmva-troop-members-widget__button--add"
      @click="addRow"
    >
      Add member
    </button>
  </div>
</template>

<style scoped>
.rmva-troop-members-widget {
  --rmva-troop-members-space-xs: 3px;
  --rmva-troop-members-space-md: 8px;
  --rmva-troop-members-space-lg: 10px;
  --rmva-troop-members-font-sm: 12px;
  --rmva-troop-members-font-md: 13px;
  --rmva-troop-members-radius-md: 8px;
  --rmva-troop-members-radius-pill: 999px;
  --rmva-troop-members-bg-control: #0d1117;
  --rmva-troop-members-bg-row: #161b22;
  --rmva-troop-members-bg-button: #21262d;
  --rmva-troop-members-border: #30363d;
  --rmva-troop-members-text: #e6edf3;
  --rmva-troop-members-muted: #8b949e;
  --rmva-troop-members-accent: #58a6ff;
  --rmva-troop-members-focus-ring: rgba(88, 166, 255, 0.18);
  --rmva-troop-members-danger: #f85149;
  display: flex;
  flex-direction: column;
  gap: var(--rmva-troop-members-space-md);
  color: var(--rmva-troop-members-text);
  font-size: var(--rmva-troop-members-font-md);
}

.rmva-troop-members-widget__row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(150px, 1fr) 80px 80px auto auto;
  align-items: center;
  gap: var(--rmva-troop-members-space-lg);
  border: 1px solid var(--rmva-troop-members-border);
  border-radius: var(--rmva-troop-members-radius-md);
  background: var(--rmva-troop-members-bg-row);
  padding: var(--rmva-troop-members-space-md) var(--rmva-troop-members-space-lg);
}

.rmva-troop-members-widget__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rmva-troop-members-space-md);
  min-width: 0;
}

.rmva-troop-members-widget__line {
  line-height: 1.5;
}

.rmva-troop-members-widget__tag {
  border-radius: var(--rmva-troop-members-radius-pill);
  background: var(--rmva-troop-members-bg-button);
  color: var(--rmva-troop-members-muted);
  padding: var(--rmva-troop-members-space-xs) var(--rmva-troop-members-space-md);
  font-size: var(--rmva-troop-members-font-sm);
  font-weight: 600;
}

.rmva-troop-members-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rmva-troop-members-widget__label {
  color: var(--rmva-troop-members-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-troop-members-widget__control {
  width: 100%;
  box-sizing: border-box;
  background: var(--rmva-troop-members-bg-control);
  border: 1px solid var(--rmva-troop-members-border);
  color: var(--rmva-troop-members-text);
  border-radius: var(--rmva-troop-members-radius-md);
  padding: var(--rmva-troop-members-space-md) var(--rmva-troop-members-space-lg);
  font-size: var(--rmva-troop-members-font-md);
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-troop-members-widget__control:focus {
  border-color: var(--rmva-troop-members-accent);
  box-shadow: 0 0 0 2px var(--rmva-troop-members-focus-ring);
}

.rmva-troop-members-widget__check-field {
  display: inline-flex;
  align-items: center;
  gap: var(--rmva-troop-members-space-md);
  color: var(--rmva-troop-members-text);
  font-size: var(--rmva-troop-members-font-sm);
  font-weight: 600;
}

.rmva-troop-members-widget__checkbox {
  width: 16px;
  height: 16px;
  accent-color: var(--rmva-troop-members-accent);
}

.rmva-troop-members-widget__button {
  border: 1px solid var(--rmva-troop-members-border);
  border-radius: var(--rmva-troop-members-radius-md);
  background: var(--rmva-troop-members-bg-button);
  color: var(--rmva-troop-members-text);
  padding: var(--rmva-troop-members-space-md) var(--rmva-troop-members-space-lg);
  font-size: var(--rmva-troop-members-font-sm);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}

.rmva-troop-members-widget__button:hover,
.rmva-troop-members-widget__button:focus-visible {
  border-color: var(--rmva-troop-members-accent);
  color: var(--rmva-troop-members-accent);
  outline: none;
}

.rmva-troop-members-widget__button--danger:hover,
.rmva-troop-members-widget__button--danger:focus-visible {
  border-color: var(--rmva-troop-members-danger);
  color: var(--rmva-troop-members-danger);
}

.rmva-troop-members-widget__button--add {
  align-self: flex-start;
}

.rmva-troop-members-widget__empty {
  margin: 0;
  color: var(--rmva-troop-members-muted);
  font-size: var(--rmva-troop-members-font-md);
  font-style: italic;
}

@media (max-width: 860px) {
  .rmva-troop-members-widget__row {
    grid-template-columns: 1fr;
  }

  .rmva-troop-members-widget__button {
    justify-self: flex-start;
  }
}
</style>
