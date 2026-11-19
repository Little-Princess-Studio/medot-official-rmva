<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useDatabaseStore } from '@core/store/useDatabaseStore';

/**
 * Selectable editor for an actor's `equips` array (RPG::Actor#@equips).
 *
 * VX Ace actors have 5 fixed equipment slots; slot 0 references the WEAPONS
 * table, slots 1-4 reference the ARMORS table (the default etype layout
 * Weapon/Shield/Head/Body/Accessory). Instead of showing raw ids in text
 * inputs, each slot is a dropdown resolving id -> item name.
 *
 * Data shape (from mapper `refIdArray`): an array of length 5 where an empty
 * slot is the NUMBER 0 (sentinel) and an occupied slot is a STRING id. This
 * widget preserves that exactly: it emits number 0 for cleared slots and the
 * string id for set slots, so the round-trip stays byte-identical.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const databaseStore = useDatabaseStore();

interface SlotDef {
  label: string;
  table: 'weapons' | 'armors';
}

// Slot index -> { display label, target table }. Fixed 5-slot VX Ace layout.
const SLOT_DEFS: readonly SlotDef[] = [
  { label: 'slotWeapon', table: 'weapons' },
  { label: 'slotShield', table: 'armors' },
  { label: 'slotHead', table: 'armors' },
  { label: 'slotBody', table: 'armors' },
  { label: 'slotAccessory', table: 'armors' }
];

const SLOT_COUNT = SLOT_DEFS.length;

interface RowOption {
  selectValue: string;
  rawValue: unknown;
  label: string;
}

/** The current 5-slot value, normalized to a fixed-length array. */
const slots = computed<unknown[]>(() => {
  const value = Array.isArray(props.modelValue) ? props.modelValue : [];
  const result: unknown[] = [];
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    result.push(value[i] ?? 0);
  }
  return result;
});

/** Options for a given target table (same resolution as RefWidget). */
const optionsForTable = (table: string): RowOption[] => {
  const rows = databaseStore.database[table];
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return [];

  return Object.entries(rows as Record<string, unknown>)
    .filter((entry): entry is [string, Record<string, unknown>] => {
      const row = entry[1];
      return Boolean(row && typeof row === 'object' && !Array.isArray(row));
    })
    .map(([rowKey, row]) => {
      const idSource = row.id;
      const rawValue = idSource === undefined || idSource === null ? rowKey : idSource;
      const nameSource = row.name;
      const label = typeof nameSource === 'string' && nameSource.length > 0 ? nameSource : String(rawValue);
      return { selectValue: String(rawValue), rawValue, label };
    });
};

interface SlotView {
  index: number;
  label: string;
  options: RowOption[];
  selectedValue: string;
}

const slotViews = computed<SlotView[]>(() =>
  SLOT_DEFS.map((def, index) => {
    const current = slots.value[index];
    const isEmpty = current === 0 || current === undefined || current === null;
    return {
      index,
      label: $t(`schemaWidgets.equips.${def.label}`),
      options: optionsForTable(def.table),
      selectedValue: isEmpty ? '' : String(current)
    };
  })
);

const handleChange = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;

  const next = slots.value.slice();
  const raw = target.value;
  if (!raw) {
    next[index] = 0; // empty sentinel: NUMBER 0 (never "0")
  } else {
    const option = slotViews.value[index]?.options.find((o) => o.selectValue === raw);
    next[index] = option ? option.rawValue : raw;
  }
  emit('update:modelValue', next);
};
</script>

<template>
  <div
    class="rmva-equips-widget"
    :data-field="field.name"
  >
    <label
      v-for="slot in slotViews"
      :key="slot.index"
      class="rmva-equips-widget__slot"
    >
      <span class="rmva-equips-widget__label">{{ slot.label }}</span>
      <select
        class="rmva-equips-widget__select"
        :data-slot="slot.index"
        :value="slot.selectedValue"
        @change="handleChange(slot.index, $event)"
      >
        <option value="">{{ $t('common.none') }}</option>
        <option
          v-for="option in slot.options"
          :key="option.selectValue"
          :value="option.selectValue"
        >
          {{ option.label }}
        </option>
      </select>
    </label>
  </div>
</template>

<style scoped>
.rmva-equips-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rmva-equips-widget__slot {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}

.rmva-equips-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.rmva-equips-widget__select {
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

.rmva-equips-widget__select:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}
</style>
