<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import RefEquipsWidget from './RefEquipsWidget.vue';
import RmvaRefSelect from './RmvaRefSelect.vue';

/**
 * Editor for `RPG::System#@test_battlers` (RPG::System::TestBattler array).
 *
 * The native export (`dbComplexExport` shape `testBattlers`) patches each
 * battler in place and creates native TestBattler objects when the party grows.
 * The widget permits one through four members.
 * Per battler it edits only the three supported values — `@actor_id`, `@level`
 * and the nested `@equips` int array — and spreads the original object so every
 * other field survives untouched.
 *
 * Equips reuse {@link RefEquipsWidget} (weapon + four armor slots). That widget
 * emits STRING ids for occupied slots and number 0 for empty ones, while the
 * Marshal contract requires INTEGERS, so the update is converted back to ints.
 * Slots beyond the fixed five are carried through unchanged rather than dropped.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const database = useDatabaseStore();

const localized = (en: string, zh: string): string =>
  i18n.global.locale.value === 'zh-CN' ? zh : en;

const EQUIP_SLOTS = 5;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return null;
};

interface BattlerRow {
  index: number;
  actorId: number;
  level: number;
  equips: number[];
  actorName: string | undefined;
}

const battlers = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);
function addBattler(): void {
  emit('update:modelValue', [...battlers.value, { actorId: 1, level: 1, equips: [0,0,0,0,0] }]);
}
function removeBattler(index: number): void {
  emit('update:modelValue', battlers.value.filter((_entry, position) => position !== index));
}

const actorName = (actorId: number): string | undefined => {
  const row = database.getRow('actors', String(actorId));
  const name = row?.name;
  return typeof name === 'string' && name.length > 0 ? name : undefined;
};

const equipsOf = (value: unknown): number[] => {
  if (!Array.isArray(value)) return [];
  // Slot POSITION is semantic (0 = weapon, 1-4 = armors), so a non-integer entry
  // becomes 0 instead of being dropped, which would shift every later slot.
  return value.map((entry) => toInt(entry) ?? 0);
};

const rows = computed<BattlerRow[]>(() =>
  battlers.value.map((entry, index) => {
    const source = isRecord(entry) ? entry : {};
    const actorId = toInt(source.actorId) ?? 0;
    return {
      index,
      actorId,
      level: toInt(source.level) ?? 1,
      equips: equipsOf(source.equips),
      actorName: actorName(actorId)
    };
  })
);

const equipFieldFor = (index: number): FieldSchema => ({
  ...props.field,
  name: `${props.field.name}.${index}.equips`,
  label: localized('Equips', '装备'),
  type: 'array'
});

const commitRow = (index: number, patch: Record<string, unknown>): void => {
  emit('update:modelValue', battlers.value.map((entry, position) =>
    position === index ? { ...(isRecord(entry) ? entry : {}), ...patch } : entry
  ));
};

const updateActor = (index: number, value: unknown): void => {
  const actorId = toInt(value);
  if (actorId === null) return;
  commitRow(index, { actorId });
};

const updateLevel = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const parsed = toInt(target.value);
  if (parsed === null) return;
  commitRow(index, { level: Math.max(1, parsed) });
};

/** RefEquipsWidget emits strings for set slots; the Marshal contract needs ints. */
const updateEquips = (row: BattlerRow, value: unknown): void => {
  const slots = Array.isArray(value) ? value : [];
  const next: number[] = [];
  for (let slot = 0; slot < EQUIP_SLOTS; slot += 1) {
    const entry = slots[slot];
    if (entry === 0 || entry === undefined || entry === null) {
      next.push(0);
      continue;
    }
    // A non-numeric id is not representable in the Marshal int array; keep the
    // retained slot value rather than silently clearing the equipment.
    next.push(toInt(entry) ?? row.equips[slot] ?? 0);
  }
  // Preserve any extra slots the native data carries beyond the five UI slots.
  next.push(...row.equips.slice(EQUIP_SLOTS));
  commitRow(row.index, { equips: next });
};

const asEquipSlots = (equips: readonly number[]): unknown[] => {
  const slots: unknown[] = [];
  for (let slot = 0; slot < EQUIP_SLOTS; slot += 1) {
    const id = equips[slot] ?? 0;
    // RefEquipsWidget treats number 0 as the empty sentinel and string ids as set.
    slots.push(id === 0 ? 0 : String(id));
  }
  return slots;
};
</script>

<template>
  <div
    class="rmva-system-widget rmva-test-battlers-widget"
    :data-field="field.name"
  >
    <header class="rmva-system-widget__header">
      <span class="rmva-system-widget__title">{{ localized('Test battlers', '战斗测试成员') }}</span>
      <span class="rmva-system-widget__badge">{{ battlers.length }} / 4</span>
    </header>

    <p class="rmva-test-battlers-widget__hint">
      <button
        type="button"
        :disabled="battlers.length >= 4"
        @click="addBattler"
      >
        {{ localized('Add member', '添加成员') }}
      </button>
    </p>

    <p
      v-if="rows.length === 0"
      class="rmva-system-widget__empty"
    >
      {{ $t('common.none') }}
    </p>

    <div
      v-for="row in rows"
      :key="row.index"
      class="rmva-test-battlers-widget__row"
    >
      <div class="rmva-test-battlers-widget__heading">
        <button
          type="button"
          :disabled="battlers.length <= 1"
          @click="removeBattler(row.index)"
        >
          {{ localized('Remove', '移除') }}
        </button>
        <span class="rmva-test-battlers-widget__order">{{ row.index + 1 }}</span>
        <span class="rmva-test-battlers-widget__identity">
          <span class="rmva-test-battlers-widget__name">
            {{ row.actorName ?? localized('Missing actor', '缺失角色') }}
          </span>
          <span class="rmva-test-battlers-widget__meta">#{{ row.actorId }} · {{ localized('Level', '等级') }} {{ row.level }}</span>
        </span>
      </div>

      <div class="rmva-test-battlers-widget__fields">
        <label class="rmva-test-battlers-widget__field">
          <span class="rmva-test-battlers-widget__label">{{ localized('Actor', '角色') }}</span>
          <RmvaRefSelect
            table="actors"
            :model-value="row.actorId"
            @update:model-value="(value) => updateActor(row.index, value)"
          />
        </label>
        <label class="rmva-test-battlers-widget__field">
          <span class="rmva-test-battlers-widget__label">{{ localized('Level', '等级') }}</span>
          <input
            class="rmva-test-battlers-widget__input"
            type="number"
            min="1"
            step="1"
            :value="row.level"
            :data-battler-level="row.index"
            @input="updateLevel(row.index, $event)"
          >
        </label>
      </div>

      <div class="rmva-test-battlers-widget__equips">
        <span class="rmva-test-battlers-widget__label">{{ localized('Equips', '装备') }}</span>
        <RefEquipsWidget
          :field="equipFieldFor(row.index)"
          :model-value="asEquipSlots(row.equips)"
          @update:model-value="(value) => updateEquips(row, value)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.rmva-system-widget {
  grid-column: 1 / -1;
  width: 100%;
  box-sizing: border-box;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-system-widget__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.rmva-system-widget__title {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
  font-weight: 700;
}

.rmva-system-widget__badge {
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
}

.rmva-system-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-test-battlers-widget__hint {
  margin: 0 0 10px;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  line-height: 1.4;
}

.rmva-test-battlers-widget__row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 10px;
  margin-bottom: 8px;
}

.rmva-test-battlers-widget__heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.rmva-test-battlers-widget__order {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 700;
}

.rmva-test-battlers-widget__identity {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.rmva-test-battlers-widget__name {
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-test-battlers-widget__meta {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
}

.rmva-test-battlers-widget__fields {
  display: grid;
  grid-template-columns: minmax(180px, 1.4fr) minmax(96px, 0.6fr);
  gap: 10px;
}

.rmva-test-battlers-widget__field {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.rmva-test-battlers-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rmva-test-battlers-widget__input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-test-battlers-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-test-battlers-widget__equips {
  padding-top: 8px;
  border-top: 1px solid var(--medot-border, #30363d);
  display: grid;
  gap: 5px;
  border-top: 1px solid var(--medot-border, #30363d);
  padding-top: 8px;
}

@container database-field (max-width: 420px) {
  .rmva-test-battlers-widget__fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
