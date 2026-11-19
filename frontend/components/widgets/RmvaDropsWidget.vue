<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { DROP_KIND_LABEL } from '../../database/rmvaCodes';
import { defaultDropItem, dropSpec } from '../../database/rmvaEditDescriptors';
import { formatDropItem, type RmvaDropItem } from '../../database/rmvaFormatters';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const resolver = createRmvaResolver();

interface DropItem extends RmvaDropItem {
  [key: string]: unknown;
}

interface DropRowView {
  item: DropItem;
  line: string;
  table?: string;
  isUnknownKind: boolean;
}

interface KindOption {
  value: number;
  label: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const kindOptions = computed<KindOption[]>(() => Object.entries(DROP_KIND_LABEL).map(([value, label]) => ({ value: Number(value), label })));
const items = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);

const isKnownDropKind = (kind: number): boolean => DROP_KIND_LABEL[kind] !== undefined;

const toDropItem = (value: unknown): DropItem => {
  const base = isRecord(value) ? value : {};
  const kind = typeof base.kind === 'number' ? base.kind : 0;
  const dataId = kind === 0 ? 0 : (typeof base.dataId === 'number' ? base.dataId : 0);
  return {
    ...base,
    kind,
    dataId,
    denominator: typeof base.denominator === 'number' ? base.denominator : 1
  };
};

const rows = computed<DropRowView[]>(() => items.value.map((item) => {
  const drop = toDropItem(item);
  const source = dropSpec(drop.kind);
  return {
    item: drop,
    line: formatDropItem(drop, resolver),
    table: source.kind === 'table' ? source.table : undefined,
    isUnknownKind: !isKnownDropKind(drop.kind)
  };
}));

const addRow = (): void => {
  emit('update:modelValue', [...items.value, defaultDropItem(0)]);
};

const removeRow = (index: number): void => {
  emit('update:modelValue', items.value.filter((_, i) => i !== index));
};

const updateRow = (index: number, patch: Partial<DropItem>): void => {
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...toDropItem(item), ...patch } : item));
};

const updateKind = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const kind = Number(target.value);
  if (!Number.isFinite(kind)) return;
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...toDropItem(item), ...defaultDropItem(kind) } : item));
};

const updateNumber = (index: number, key: 'dataId' | 'denominator', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateRow(index, { [key]: next });
};

const updateNumberInput = (index: number, key: 'dataId' | 'denominator', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(index, key, target.value);
};
</script>

<template>
  <div
    class="rmva-drops-widget"
    :data-field="field.name"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="rmva-drops-widget__row"
      :data-row-index="index"
    >
      <div class="rmva-drops-widget__summary">
        <span class="rmva-drops-widget__chip">{{ row.line }}</span>
      </div>
      <label class="rmva-drops-widget__field">
        <span class="rmva-drops-widget__label">Kind</span>
        <select
          class="rmva-drops-widget__control"
          data-field-kind="kind"
          :data-row-index="index"
          :value="row.item.kind"
          @change="updateKind(index, $event)"
        >
          <option
            v-if="row.isUnknownKind"
            :value="row.item.kind"
          >#{{ row.item.kind }}</option>
          <option
            v-for="option in kindOptions"
            :key="option.value"
            :value="option.value"
          >{{ option.label }}</option>
        </select>
      </label>
      <label
        v-if="row.table"
        class="rmva-drops-widget__field"
      >
        <span class="rmva-drops-widget__label">Data</span>
        <RmvaRefSelect
          :table="row.table"
          :model-value="row.item.dataId"
          data-field-kind="dataId"
          :data-row-index="index"
          @update:model-value="(id) => updateRow(index, { dataId: id })"
        />
      </label>
      <span
        v-else
        class="rmva-drops-widget__spacer"
        aria-hidden="true"
      />
      <label class="rmva-drops-widget__field">
        <span class="rmva-drops-widget__label">Denominator</span>
        <input
          class="rmva-drops-widget__control"
          type="number"
          min="1"
          step="1"
          data-field-kind="denominator"
          :data-row-index="index"
          :value="row.item.denominator"
          @input="updateNumberInput(index, 'denominator', $event)"
        >
      </label>
      <button
        type="button"
        class="rmva-drops-widget__button rmva-drops-widget__button--danger"
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        @click="removeRow(index)"
      >
        ×
      </button>
    </div>
    <p
      v-if="items.length === 0"
      class="rmva-drops-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      type="button"
      class="rmva-drops-widget__button rmva-drops-widget__button--add"
      @click="addRow"
    >
      Add drop
    </button>
  </div>
</template>

<style scoped>
.rmva-drops-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-drops-widget__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
}

.rmva-drops-widget__summary {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  display: flex;
  min-width: 0;
}

.rmva-drops-widget__chip {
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

.rmva-drops-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rmva-drops-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-drops-widget__control {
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

.rmva-drops-widget__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-drops-widget__spacer {
  min-width: 0;
}

.rmva-drops-widget__button {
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

.rmva-drops-widget__button:hover,
.rmva-drops-widget__button:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-drops-widget__button--danger:hover,
.rmva-drops-widget__button--danger:focus-visible {
  border-color: var(--medot-danger, #f85149);
  color: var(--medot-danger, #f85149);
}

.rmva-drops-widget__button--add {
  align-self: flex-start;
}

.rmva-drops-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

@container database-field (max-width: 420px) {
  .rmva-drops-widget__row {
    grid-template-columns: 1fr;
  }

  .rmva-drops-widget__button {
    justify-self: flex-start;
  }
}
.rmva-drops-widget__row { position: relative; padding-right: 38px; }
.rmva-drops-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-drops-widget__button--danger:hover, .rmva-drops-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
