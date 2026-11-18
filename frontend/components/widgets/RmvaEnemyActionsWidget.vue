<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { ACTION_CONDITION_LABEL } from '../../database/rmvaCodes';
import {
  defaultDataIdFor,
  defaultEnemyAction,
  enemyActionParam1Source,
  type DataIdSource
} from '../../database/rmvaEditDescriptors';
import { formatEnemyAction, type RmvaEnemyAction } from '../../database/rmvaFormatters';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const local = (en:string,zh:string):string => i18n.global.locale.value==='zh-CN'?zh:en;
const resolver = createRmvaResolver();

interface EnemyActionItem extends RmvaEnemyAction {
  [key: string]: unknown;
}

interface EnemyActionRowView {
  item: EnemyActionItem;
  line: string;
  param1Source: DataIdSource;
  isUnknownConditionType: boolean;
}

interface ConditionOption {
  value: number;
  label: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const conditionOptions = computed<ConditionOption[]>(() => Object.entries(ACTION_CONDITION_LABEL).map(([value, label]) => ({ value: Number(value), label: i18n.global.locale.value==='zh-CN'?['始终','回合','HP比例','MP比例','状态','队伍等级','开关'][Number(value)]??label:label })));
const items = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);

const isKnownConditionType = (conditionType: number): boolean => ACTION_CONDITION_LABEL[conditionType] !== undefined;

const toEnemyActionItem = (value: unknown): EnemyActionItem => {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    skillId: typeof base.skillId === 'number' ? base.skillId : 1,
    conditionType: typeof base.conditionType === 'number' ? base.conditionType : 0,
    conditionParam1: typeof base.conditionParam1 === 'number' ? base.conditionParam1 : 0,
    conditionParam2: typeof base.conditionParam2 === 'number' ? base.conditionParam2 : 0,
    rating: typeof base.rating === 'number' ? base.rating : 5
  };
};

const rows = computed<EnemyActionRowView[]>(() => items.value.map((item) => {
  const action = toEnemyActionItem(item);
  return {
    item: action,
    line: formatEnemyAction(action, resolver),
    param1Source: enemyActionParam1Source(action.conditionType),
    isUnknownConditionType: !isKnownConditionType(action.conditionType)
  };
}));

const addRow = (): void => {
  emit('update:modelValue', [...items.value, defaultEnemyAction()]);
};

const removeRow = (index: number): void => {
  emit('update:modelValue', items.value.filter((_, i) => i !== index));
};

const updateRow = (index: number, patch: Partial<EnemyActionItem>): void => {
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...toEnemyActionItem(item), ...patch } : item));
};

const updateConditionType = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const conditionType = Number(target.value);
  if (!Number.isFinite(conditionType)) return;
  const previous = toEnemyActionItem(items.value[index]);
  const previousSource = enemyActionParam1Source(previous.conditionType);
  const nextSource = enemyActionParam1Source(conditionType);
  const patch: Partial<EnemyActionItem> = { conditionType };
  if (previousSource.kind !== nextSource.kind || previousSource.table !== nextSource.table || previousSource.systemField !== nextSource.systemField) {
    patch.conditionParam1 = defaultDataIdFor(nextSource);
  }
  updateRow(index, patch);
};

const updateNumber = (index: number, key: 'skillId' | 'conditionParam1' | 'conditionParam2' | 'rating', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateRow(index, { [key]: next });
};

const updateNumberInput = (index: number, key: 'conditionParam1' | 'conditionParam2' | 'rating', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(index, key, target.value);
};
</script>

<template>
  <div
    class="rmva-enemy-actions-widget"
    :data-field="field.name"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="rmva-enemy-actions-widget__row"
      :data-row-index="index"
    >
      <div class="rmva-enemy-actions-widget__summary">
        <span class="rmva-enemy-actions-widget__chip">{{ row.line }}</span>
      </div>
      <label class="rmva-enemy-actions-widget__field">
        <span class="rmva-enemy-actions-widget__label">{{ local('Skill','技能') }}</span>
        <RmvaRefSelect
          :table="'skills'"
          :model-value="row.item.skillId"
          data-field-kind="skillId"
          :data-row-index="index"
          @update:model-value="(id) => updateRow(index, { skillId: id })"
        />
      </label>
      <label class="rmva-enemy-actions-widget__field">
        <span class="rmva-enemy-actions-widget__label">{{ local('Condition','条件') }}</span>
        <select
          class="rmva-enemy-actions-widget__control"
          data-field-kind="conditionType"
          :data-row-index="index"
          :value="row.item.conditionType"
          @change="updateConditionType(index, $event)"
        >
          <option
            v-if="row.isUnknownConditionType"
            :value="row.item.conditionType"
          >#{{ row.item.conditionType }}</option>
          <option
            v-for="option in conditionOptions"
            :key="option.value"
            :value="option.value"
          >{{ option.label }}</option>
        </select>
      </label>
      <label
        v-if="row.param1Source.kind === 'table' && row.param1Source.table"
        class="rmva-enemy-actions-widget__field"
      >
        <span class="rmva-enemy-actions-widget__label">{{ local('Condition value','条件值') }}</span>
        <RmvaRefSelect
          :table="row.param1Source.table"
          :model-value="row.item.conditionParam1"
          data-field-kind="conditionParam1"
          :data-row-index="index"
          @update:model-value="(id) => updateRow(index, { conditionParam1: id })"
        />
      </label>
      <label
        v-else
        class="rmva-enemy-actions-widget__field"
      >
        <span class="rmva-enemy-actions-widget__label">{{ local('Condition value','条件值') }}</span>
        <input
          class="rmva-enemy-actions-widget__control"
          type="number"
          step="any"
          data-field-kind="conditionParam1"
          :data-row-index="index"
          :value="row.item.conditionParam1"
          @input="updateNumberInput(index, 'conditionParam1', $event)"
        >
      </label>
      <label class="rmva-enemy-actions-widget__field">
        <span class="rmva-enemy-actions-widget__label">{{ local('Upper bound / interval','上限／间隔') }}</span>
        <input
          class="rmva-enemy-actions-widget__control"
          type="number"
          step="any"
          data-field-kind="conditionParam2"
          :data-row-index="index"
          :value="row.item.conditionParam2"
          @input="updateNumberInput(index, 'conditionParam2', $event)"
        >
      </label>
      <label class="rmva-enemy-actions-widget__field">
        <span class="rmva-enemy-actions-widget__label">{{ local('Rating','优先度') }}</span>
        <input
          class="rmva-enemy-actions-widget__control"
          type="number"
          min="1"
          max="10"
          step="1"
          data-field-kind="rating"
          :data-row-index="index"
          :value="row.item.rating"
          @input="updateNumberInput(index, 'rating', $event)"
        >
      </label>
      <button
        type="button"
        class="rmva-enemy-actions-widget__button rmva-enemy-actions-widget__button--danger"
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        @click="removeRow(index)"
      >
        ×
      </button>
    </div>
    <p
      v-if="items.length === 0"
      class="rmva-enemy-actions-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      type="button"
      class="rmva-enemy-actions-widget__button rmva-enemy-actions-widget__button--add"
      @click="addRow"
    >
      Add action
    </button>
  </div>
</template>

<style scoped>
.rmva-enemy-actions-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-enemy-actions-widget__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
}

.rmva-enemy-actions-widget__summary {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  display: flex;
  min-width: 0;
}

.rmva-enemy-actions-widget__chip {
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

.rmva-enemy-actions-widget__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.rmva-enemy-actions-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-enemy-actions-widget__control {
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

.rmva-enemy-actions-widget__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-enemy-actions-widget__button {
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

.rmva-enemy-actions-widget__button:hover,
.rmva-enemy-actions-widget__button:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-enemy-actions-widget__button--danger:hover,
.rmva-enemy-actions-widget__button--danger:focus-visible {
  border-color: var(--medot-danger, #f85149);
  color: var(--medot-danger, #f85149);
}

.rmva-enemy-actions-widget__button--add {
  align-self: flex-start;
}

.rmva-enemy-actions-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

@container database-field (max-width: 420px) {
  .rmva-enemy-actions-widget__row {
    grid-template-columns: 1fr;
  }

  .rmva-enemy-actions-widget__button {
    justify-self: flex-start;
  }
}
.rmva-enemy-actions-widget__row { position: relative; padding-right: 38px; }
.rmva-enemy-actions-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-enemy-actions-widget__button--danger:hover, .rmva-enemy-actions-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
