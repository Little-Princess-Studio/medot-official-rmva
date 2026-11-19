<script setup lang="ts">
import { computed, ref } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import RmvaGoodsIcon from '../RmvaGoodsIcon.vue';
import RmvaRefSelect from './RmvaRefSelect.vue';

/**
 * Editor for `RPG::System#@party_members`, a plain integer array of actor ids.
 *
 * The export contract (`dbComplexExport` shape `intArray`) allows length changes
 * because bare integers carry no Marshal object identity, so add/remove/reorder
 * are all byte-safe. Every edit emits a NEW array of NUMBERS; the widget never
 * emits strings or object wrappers.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const database = useDatabaseStore();

const localized = (en: string, zh: string): string =>
  i18n.global.locale.value === 'zh-CN' ? zh : en;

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

interface ActorRef {
  id: number;
  name: string;
  iconIndex: number;
  faceName: string;
  faceIndex: number;
}

interface PartyRow {
  index: number;
  id: number;
  actor: ActorRef | undefined;
}

const actors = computed<ActorRef[]>(() => {
  const rows = database.database['actors'];
  if (!isRecord(rows)) return [];
  return Object.entries(rows)
    .flatMap(([key, row]): ActorRef[] => {
      if (!isRecord(row)) return [];
      const id = toInt(row.id ?? key);
      if (id === null) return [];
      return [{
        id,
        name: typeof row.name === 'string' && row.name.length > 0 ? row.name : `#${id}`,
        iconIndex: toInt(row.iconIndex) ?? 0,
        faceName: typeof row.faceName === 'string' ? row.faceName : '',
        faceIndex: toInt(row.faceIndex) ?? 0
      }];
    })
    .sort((left, right) => left.id - right.id);
});

const actorById = computed<Map<number, ActorRef>>(() =>
  new Map(actors.value.map((actor) => [actor.id, actor]))
);

const party = computed<number[]>(() => {
  if (!Array.isArray(props.modelValue)) return [];
  return props.modelValue.flatMap((entry): number[] => {
    const id = toInt(entry);
    return id === null ? [] : [id];
  });
});

const rows = computed<PartyRow[]>(() =>
  party.value.map((id, index) => ({ index, id, actor: actorById.value.get(id) }))
);

const availableActors = computed<ActorRef[]>(() =>
  actors.value.filter((actor) => !party.value.includes(actor.id))
);

const addSelection = ref<number | null>(null);

const effectiveAddId = computed<number | null>(() => {
  const selected = addSelection.value;
  if (selected !== null && availableActors.value.some((actor) => actor.id === selected)) {
    return selected;
  }
  return availableActors.value[0]?.id ?? null;
});

const commit = (next: number[]): void => {
  emit('update:modelValue', next);
};

const updateActor = (index: number, value: unknown): void => {
  const id = toInt(value);
  if (id === null) return;
  commit(party.value.map((entry, position) => (position === index ? id : entry)));
};

const removeMember = (index: number): void => {
  commit(party.value.filter((_entry, position) => position !== index));
};

const moveMember = (index: number, delta: number): void => {
  const target = index + delta;
  if (target < 0 || target >= party.value.length) return;
  const next = party.value.slice();
  const current = next[index];
  const swapped = next[target];
  if (current === undefined || swapped === undefined) return;
  next[index] = swapped;
  next[target] = current;
  commit(next);
};

const handleAddSelection = (event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  addSelection.value = toInt(target.value);
};

const addMember = (): void => {
  const id = effectiveAddId.value;
  if (id === null) return;
  commit([...party.value, id]);
  addSelection.value = null;
};
</script>

<template>
  <div
    class="rmva-system-widget rmva-party-widget"
    :data-field="field.name"
  >
    <header class="rmva-system-widget__header">
      <span class="rmva-system-widget__title">{{ localized('Party members', '队伍成员') }}</span>
      <span class="rmva-system-widget__badge">{{ party.length }}</span>
    </header>

    <p
      v-if="rows.length === 0"
      class="rmva-system-widget__empty"
    >
      {{ $t('common.none') }}
    </p>

    <ol
      v-else
      class="rmva-party-widget__list"
    >
      <li
        v-for="row in rows"
        :key="`${row.index}-${row.id}`"
        class="rmva-party-widget__row"
      >
        <span class="rmva-party-widget__order">{{ row.index + 1 }}</span>
        <span class="rmva-party-widget__icon">
          <RmvaGoodsIcon :index="row.actor?.iconIndex ?? 0" />
        </span>
        <span class="rmva-party-widget__identity">
          <span class="rmva-party-widget__name">
            {{ row.actor?.name ?? localized('Missing actor', '缺失角色') }}
          </span>
          <span class="rmva-party-widget__meta">
            #{{ row.id }}<template v-if="row.actor?.faceName"> · {{ row.actor.faceName }}#{{ row.actor.faceIndex }}</template>
          </span>
        </span>
        <label class="rmva-party-widget__field">
          <span class="rmva-party-widget__label">{{ localized('Actor', '角色') }}</span>
          <RmvaRefSelect
            table="actors"
            :model-value="row.id"
            @update:model-value="(value) => updateActor(row.index, value)"
          />
        </label>
        <span class="rmva-party-widget__actions">
          <button
            type="button"
            class="rmva-party-widget__button"
            :disabled="row.index === 0"
            :aria-label="localized('Move up', '上移')"
            @click="moveMember(row.index, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="rmva-party-widget__button"
            :disabled="row.index === rows.length - 1"
            :aria-label="localized('Move down', '下移')"
            @click="moveMember(row.index, 1)"
          >
            ↓
          </button>
          <button
            type="button"
            class="rmva-party-widget__button rmva-party-widget__button--danger"
            :aria-label="localized('Remove', '移除')"
            :title="localized('Remove', '移除')"
            @click="removeMember(row.index)"
          >
            ×
          </button>
        </span>
      </li>
    </ol>

    <div class="rmva-party-widget__add">
      <select
        class="rmva-party-widget__add-select"
        :value="effectiveAddId === null ? '' : String(effectiveAddId)"
        :disabled="availableActors.length === 0"
        :aria-label="localized('Actor to add', '要添加的角色')"
        @change="handleAddSelection"
      >
        <option
          v-if="availableActors.length === 0"
          value=""
        >
          {{ localized('All actors are already in the party', '所有角色都已在队伍中') }}
        </option>
        <option
          v-for="actor in availableActors"
          :key="actor.id"
          :value="String(actor.id)"
        >
          {{ actor.id }}: {{ actor.name }}
        </option>
      </select>
      <button
        type="button"
        class="rmva-party-widget__button rmva-party-widget__button--add"
        :disabled="effectiveAddId === null"
        @click="addMember"
      >
        {{ localized('Add member', '添加成员') }}
      </button>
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
  margin-bottom: 10px;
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

.rmva-party-widget__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rmva-party-widget__row {
  display: grid;
  grid-template-columns: 26px 28px minmax(140px, 1.2fr) minmax(160px, 1fr) auto;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
}

.rmva-party-widget__order {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 700;
}

.rmva-party-widget__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
}

.rmva-party-widget__identity {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.rmva-party-widget__name {
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-party-widget__meta {
  overflow: hidden;
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-party-widget__field {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.rmva-party-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rmva-party-widget__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.rmva-party-widget__button {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  min-width: 30px;
  min-height: 30px;
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}

.rmva-party-widget__button:hover:not(:disabled),
.rmva-party-widget__button:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-party-widget__button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.rmva-party-widget__button--danger:hover:not(:disabled),
.rmva-party-widget__button--danger:focus-visible {
  border-color: var(--medot-danger, #f85149);
  color: var(--medot-danger, #f85149);
}

.rmva-party-widget__button--add {
  background: var(--medot-success-solid, #238636);
  border-color: var(--medot-success-hover, #2ea043);
  color: #ffffff;
}

.rmva-party-widget__button--add:hover:not(:disabled),
.rmva-party-widget__button--add:focus-visible {
  background: var(--medot-success-hover, #2ea043);
  border-color: var(--medot-success-hover, #2ea043);
  color: #ffffff;
}

.rmva-party-widget__add {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.rmva-party-widget__add-select {
  flex: 1;
  min-width: 0;
  min-height: 34px;
  box-sizing: border-box;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-text-strong, #e6edf3);
  padding: 7px 10px;
  font-size: 13px;
  outline: none;
}

.rmva-party-widget__add-select:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-party-widget__add-select:disabled {
  color: var(--medot-muted, #8b949e);
  cursor: not-allowed;
}

@container database-field (max-width: 620px) {
  .rmva-party-widget__row {
    grid-template-columns: 26px 28px minmax(0, 1fr) auto;
  }

  .rmva-party-widget__field {
    grid-column: 1 / -1;
  }
}
.rmva-party-widget__row { position: relative; padding-right: 38px; }
.rmva-party-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-party-widget__button--danger:hover, .rmva-party-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
