<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import { useDatabaseStore } from '@core/store/useDatabaseStore';

/**
 * Shared reference dropdown for RMVA composite editors. Resolves a numeric id to
 * a row name from a database table (skills, states, enemies, ...) OR to an entry
 * in a 1-based System name array (elements, skillTypes, weaponTypes, ...), and
 * emits the chosen id as a NUMBER.
 *
 * Per Oracle: a current value that no longer resolves is shown as "Missing #N"
 * (a synthetic selected option) so the id is never silently lost or replaced by
 * the first option. The control never emits on mount — only on user change.
 */
const props = defineProps<{
  /** Database table id to resolve options from (mutually exclusive with systemField). */
  table?: string;
  /** System name-array field to resolve options from (1-based; index 0 is null). */
  systemField?: string;
  /** The current id (table row id, or system array index). */
  modelValue: number;
  /** Show a leading "None" (id 0) option. */
  allowNone?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: number): void;
}>();

const $t = i18n.global.t;
const databaseStore = useDatabaseStore();

interface RefOption {
  selectValue: string;
  rawValue: number;
  label: string;
}

const tableOptions = (table: string): RefOption[] => {
  const rows = databaseStore.database[table];
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return [];
  return Object.entries(rows as Record<string, unknown>)
    .filter((entry): entry is [string, Record<string, unknown>] => {
      const row = entry[1];
      return Boolean(row && typeof row === 'object' && !Array.isArray(row) && !('__deleted' in row && row.__deleted === true));
    })
    .map(([rowKey, row]) => {
      const idSource = row.id;
      const numeric = typeof idSource === 'number' ? idSource : Number(idSource ?? rowKey);
      const rawValue = Number.isFinite(numeric) ? numeric : Number(rowKey);
      const nameSource = row.name;
      const name = typeof nameSource === 'string' && nameSource.length > 0 ? nameSource : String(rawValue);
      return { selectValue: String(rawValue), rawValue, label: `${rawValue}: ${name}` };
    })
    .sort((left, right) => left.rawValue - right.rawValue);
};

const systemOptions = (field: string): RefOption[] => {
  const row = databaseStore.getRow('system', '1');
  if (!row || typeof row !== 'object') return [];
  const arr = (row as Record<string, unknown>)[field];
  if (!Array.isArray(arr)) return [];
  const options: RefOption[] = [];
  // The database mapper strips the native leading nil; retain 1-based ids.
  const offset = arr[0] === null ? 1 : 0;
  for (let index = offset; index < arr.length; index += 1) {
    const entry = arr[index];
    if (typeof entry === 'string' && entry.length > 0) {
      const id = index - offset + 1;
      options.push({ selectValue: String(id), rawValue: id, label: `${id}: ${entry}` });
    }
  }
  return options;
};

const baseOptions = computed<RefOption[]>(() => {
  if (props.table) return tableOptions(props.table);
  if (props.systemField) return systemOptions(props.systemField);
  return [];
});

/**
 * Options for the <select>, including a synthetic "Missing #N" entry when the
 * current value resolves to nothing (so a dangling reference stays visible and
 * selected rather than being silently coerced to another id).
 */
const options = computed<RefOption[]>(() => {
  const list = baseOptions.value;
  const current = props.modelValue;
  if (current !== 0 && current !== -1 && !list.some((option) => option.rawValue === current)) {
    return [
      { selectValue: String(current), rawValue: current, label: $t('schemaWidgets.ref.missing', { id: current }) },
      ...list
    ];
  }
  return list;
});

const selectedValue = computed<string>(() => {
  if (props.modelValue === 0 || props.modelValue === -1) return props.allowNone ? '' : '';
  return String(props.modelValue);
});

const handleChange = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const raw = target.value;
  if (!raw) {
    emit('update:modelValue', 0);
    return;
  }
  const option = options.value.find((candidate) => candidate.selectValue === raw);
  if (!option) return;
  emit('update:modelValue', option.rawValue);
};
</script>

<template>
  <select
    class="schema-widget__control rmva-ref-select"
    :data-ref-table="table"
    :data-ref-system="systemField"
    :value="selectedValue"
    :disabled="options.length === 0 && !allowNone"
    @change="handleChange"
  >
    <option
      v-if="allowNone"
      value=""
    >
      {{ $t('common.none') }}
    </option>
    <option
      v-else-if="options.length === 0"
      value=""
    >
      {{ $t('schemaWidgets.ref.noOptions') }}
    </option>
    <option
      v-for="option in options"
      :key="option.selectValue"
      :value="option.selectValue"
    >
      {{ option.label }}
    </option>
  </select>
</template>

<style scoped>
.rmva-ref-select {
  min-width: 0;
  max-width: 100%;
  text-overflow: ellipsis;
  width: 100%;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 8px 10px;
  font-size: 13px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-ref-select:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-ref-select:disabled {
  color: var(--medot-muted, #8b949e);
  cursor: not-allowed;
  opacity: 0.8;
}
</style>
