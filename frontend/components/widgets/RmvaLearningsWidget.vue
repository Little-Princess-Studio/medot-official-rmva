<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { defaultLearning } from '../../database/rmvaEditDescriptors';
import { formatLearning, type RmvaLearning } from '../../database/rmvaFormatters';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const resolver = createRmvaResolver();

interface LearningItem extends RmvaLearning {
  note?: string;
  [key: string]: unknown;
}

interface LearningRowView {
  item: LearningItem;
  line: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const toLearningItem = (value: unknown): LearningItem => {
  const base = isRecord(value) ? value : {};
  const level = typeof base.level === 'number' ? base.level : 1;
  const skillId = typeof base.skillId === 'number' ? base.skillId : 1;
  const note = typeof base.note === 'string' ? base.note : undefined;
  return note === undefined ? { ...base, level, skillId } : { ...base, level, skillId, note };
};

const items = computed(() => Array.isArray(props.modelValue) ? props.modelValue : []);

const rows = computed<LearningRowView[]>(() => items.value.map((item) => {
  const learning = toLearningItem(item);
  return { item: learning, line: formatLearning(learning, resolver) };
}));

const addRow = (): void => {
  emit('update:modelValue', [...items.value, defaultLearning()]);
};

const removeRow = (index: number): void => {
  emit('update:modelValue', items.value.filter((_, i) => i !== index));
};

const updateRow = (index: number, patch: Partial<LearningItem>): void => {
  emit('update:modelValue', items.value.map((item, i) => i === index ? { ...(isRecord(item) ? item : {}), ...patch } : item));
};

const updateNumber = (index: number, key: 'level' | 'skillId', value: unknown): void => {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  updateRow(index, { [key]: next });
};

const updateNumberInput = (index: number, key: 'level' | 'skillId', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateNumber(index, key, target.value);
};

const updateNote = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  updateRow(index, { note: target.value });
};
</script>

<template>
  <div
    class="rmva-learnings-widget"
    :data-field="field.name"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="rmva-learnings-widget__row"
    >
      <div class="rmva-learnings-widget__summary">
        <span class="rmva-learnings-widget__chip">{{ row.line }}</span>
        <span
          v-if="(row.item.note ?? '').length > 0"
          class="rmva-learnings-widget__note"
        >{{ row.item.note }}</span>
      </div>
      <label class="rmva-learnings-widget__field rmva-learnings-widget__field--level">
        <span class="rmva-learnings-widget__label">Level</span>
        <input
          class="rmva-learnings-widget__control"
          type="number"
          step="1"
          :value="row.item.level"
          @input="updateNumberInput(index, 'level', $event)"
        >
      </label>
      <label class="rmva-learnings-widget__field rmva-learnings-widget__field--skill">
        <span class="rmva-learnings-widget__label">Skill</span>
        <RmvaRefSelect
          :table="'skills'"
          :model-value="row.item.skillId"
          @update:model-value="(id) => updateRow(index, { skillId: id })"
        />
      </label>
      <label class="rmva-learnings-widget__field rmva-learnings-widget__field--note">
        <span class="rmva-learnings-widget__label">Note</span>
        <input
          class="rmva-learnings-widget__control"
          type="text"
          :value="row.item.note ?? ''"
          autocomplete="off"
          @input="updateNote(index, $event)"
        >
      </label>
      <button
        type="button"
        class="rmva-learnings-widget__button rmva-learnings-widget__button--danger"
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        @click="removeRow(index)"
      >
        ×
      </button>
    </div>
    <p
      v-if="items.length === 0"
      class="rmva-learnings-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      type="button"
      class="rmva-learnings-widget__button rmva-learnings-widget__button--add"
      @click="addRow"
    >
      Add learning
    </button>
  </div>
</template>

<style scoped>
.rmva-learnings-widget {
  --rmva-learnings-space-xs: 3px;
  --rmva-learnings-space-sm: 4px;
  --rmva-learnings-space-md: 8px;
  --rmva-learnings-space-lg: 10px;
  --rmva-learnings-font-xs: 11px;
  --rmva-learnings-font-sm: 12px;
  --rmva-learnings-font-md: 13px;
  --rmva-learnings-radius-md: var(--ui-radius, 0px);
  --rmva-learnings-radius-pill: var(--ui-radius, 0px);
  --rmva-learnings-bg-control: var(--medot-canvas, #0d1117);
  --rmva-learnings-bg-row: var(--medot-surface, #161b22);
  --rmva-learnings-bg-button: var(--medot-raised, #21262d);
  --rmva-learnings-border: var(--medot-border, #30363d);
  --rmva-learnings-text: var(--medot-text-strong, #e6edf3);
  --rmva-learnings-muted: var(--medot-muted, #8b949e);
  --rmva-learnings-accent: var(--medot-accent, #58a6ff);
  --rmva-learnings-accent-soft: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  --rmva-learnings-focus-ring: rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
  --rmva-learnings-danger: var(--medot-danger, #f85149);
  display: flex;
  flex-direction: column;
  gap: var(--rmva-learnings-space-md);
  color: var(--rmva-learnings-text);
  font-size: var(--rmva-learnings-font-md);
}

.rmva-learnings-widget__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: var(--rmva-learnings-space-lg);
  border: 1px solid var(--rmva-learnings-border);
  border-radius: var(--rmva-learnings-radius-md);
  background: var(--rmva-learnings-bg-row);
  padding: var(--rmva-learnings-space-md) var(--rmva-learnings-space-lg);
}

.rmva-learnings-widget__summary {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rmva-learnings-space-md);
  min-width: 0;
}

.rmva-learnings-widget__chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  border-radius: var(--rmva-learnings-radius-pill);
  background: var(--rmva-learnings-accent-soft);
  color: var(--rmva-learnings-accent);
  padding: var(--rmva-learnings-space-xs) var(--rmva-learnings-space-md);
  font-size: var(--rmva-learnings-font-sm);
  font-weight: 600;
  line-height: 1.4;
}

.rmva-learnings-widget__note {
  color: var(--rmva-learnings-muted);
  font-size: var(--rmva-learnings-font-sm);
}

.rmva-learnings-widget__field {
  display: flex;
  flex-direction: column;
  gap: var(--rmva-learnings-space-sm);
  min-width: 0;
}

.rmva-learnings-widget__label {
  color: var(--rmva-learnings-muted);
  font-size: var(--rmva-learnings-font-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.rmva-learnings-widget__control {
  width: 100%;
  box-sizing: border-box;
  background: var(--rmva-learnings-bg-control);
  border: 1px solid var(--rmva-learnings-border);
  color: var(--rmva-learnings-text);
  border-radius: var(--rmva-learnings-radius-md);
  padding: var(--rmva-learnings-space-md) var(--rmva-learnings-space-lg);
  font-size: var(--rmva-learnings-font-md);
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-learnings-widget__control:focus {
  border-color: var(--rmva-learnings-accent);
  box-shadow: 0 0 0 2px var(--rmva-learnings-focus-ring);
}

.rmva-learnings-widget__button {
  border: 1px solid var(--rmva-learnings-border);
  border-radius: var(--rmva-learnings-radius-md);
  background: var(--rmva-learnings-bg-button);
  color: var(--rmva-learnings-text);
  padding: var(--rmva-learnings-space-md) var(--rmva-learnings-space-lg);
  font-size: var(--rmva-learnings-font-sm);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}

.rmva-learnings-widget__button:hover,
.rmva-learnings-widget__button:focus-visible {
  border-color: var(--rmva-learnings-accent);
  color: var(--rmva-learnings-accent);
  outline: none;
}

.rmva-learnings-widget__button--danger:hover,
.rmva-learnings-widget__button--danger:focus-visible {
  border-color: var(--rmva-learnings-danger);
  color: var(--rmva-learnings-danger);
}

.rmva-learnings-widget__button--add {
  align-self: flex-start;
}

.rmva-learnings-widget__empty {
  margin: 0;
  color: var(--rmva-learnings-muted);
  font-size: var(--rmva-learnings-font-md);
  font-style: italic;
}

@container database-field (max-width: 420px) {
  .rmva-learnings-widget__row {
    grid-template-columns: 1fr;
  }

  .rmva-learnings-widget__button {
    justify-self: flex-start;
  }
}
.rmva-learnings-widget__row { position: relative; padding-right: 38px; }
.rmva-learnings-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-learnings-widget__button--danger:hover, .rmva-learnings-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
