<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import RmvaBattleTestButton from '../RmvaBattleTestButton.vue';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { resolveGraphicUrl } from '../../graphicResolver';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { defaultTroopMember } from '../../database/rmvaEditDescriptors';
import { createRmvaResolver } from '../../database/rmvaResolver';
import RmvaRefSelect from './RmvaRefSelect.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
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
const database = useDatabaseStore();
const project = useProjectStore();
const battlers = ref<Record<number, { name: string; url: string; hue: number }>>({});
const drag = ref<{ index: number; x: number; y: number } | null>(null);
let clearDrag: (() => void) | undefined;
onBeforeUnmount(() => { clearDrag?.(); });
watch(() => rows.value.map(row => row.item.enemyId), async ids => {
  const result: Record<number, { name: string; url: string; hue: number }> = {};
  for (const id of new Set(ids)) {
    const enemy = database.getRow('enemies', String(id));
    const name = typeof enemy?.battlerName === 'string' ? enemy.battlerName : '';
    result[id] = { name: String(enemy?.name ?? id), url: name ? await resolveGraphicUrl(name, 'Battlers', project.project.assetConfig.tilesetsDir, project.project.rtpPath) ?? '' : '', hue: Number(enemy?.battlerHue ?? 0) };
  }
  battlers.value = result;
}, { immediate: true });
const dragMember = (index: number, event: PointerEvent): void => {
  clearDrag?.();
  if (!(event.currentTarget instanceof HTMLElement) || !event.currentTarget.parentElement) return;
  const stage = event.currentTarget.parentElement;
  const rect = stage.getBoundingClientRect();
  const x = event.clientX, y = event.clientY, member = rows.value[index].item;
  const move = (next: PointerEvent): void => {
    drag.value = { index, x: Math.round(Math.max(0, Math.min(544, member.x + (next.clientX - x) * 544 / rect.width))), y: Math.round(Math.max(0, Math.min(416, member.y + (next.clientY - y) * 416 / rect.height))) };
  };
  const stop = (end: PointerEvent): void => {
    move(end);
    if (drag.value) updateRow(index, { x: drag.value.x, y: drag.value.y });
    drag.value = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  clearDrag = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); drag.value = null; };
};
</script>

<template>
  <RmvaBattleTestButton
    v-if="rowContext"
    :troop-id="Number(rowContext.row.value.id)"
  />
  <div
    class="rmva-troop-members-widget"
    :data-field="field.name"
  >
    <div
      class="rmva-troop-members-widget__stage"
      :aria-label="i18n.global.locale.value === 'zh-CN' ? '敌人编队' : 'Enemy formation'"
    >
      <button
        v-for="(row, index) in rows"
        :key="index"
        type="button"
        class="rmva-troop-members-widget__sprite"
        :style="{ left: `${(drag?.index === index ? drag.x : row.item.x) / 544 * 100}%`, top: `${(drag?.index === index ? drag.y : row.item.y) / 416 * 100}%`, opacity: row.item.hidden ? 0.45 : 1 }"
        :title="row.line"
        @pointerdown.prevent="dragMember(index, $event)"
      >
        <img
          v-if="battlers[row.item.enemyId]?.url"
          :src="battlers[row.item.enemyId].url"
          :alt="battlers[row.item.enemyId].name"
          :style="{ filter: `hue-rotate(${battlers[row.item.enemyId].hue}deg)` }"
        >
        <span v-else>{{ resolver.name('enemies', row.item.enemyId) }}</span>
      </button>
    </div>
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
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        @click="removeRow(index)"
      >
        ×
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
.rmva-troop-members-widget__stage { position: relative; width: 100%; max-width: 544px; aspect-ratio: 544 / 416; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border, #30363d); overflow: hidden; }
.rmva-troop-members-widget__sprite { position: absolute; transform: translate(-50%, -100%); cursor: move; touch-action: none; background: transparent; border: 0; color: var(--medot-text-strong, #e6edf3); padding: 0; }
.rmva-troop-members-widget__sprite img { display: block; max-width: 120px; max-height: 160px; }
.rmva-troop-members-widget {
  --rmva-troop-members-space-xs: 3px;
  --rmva-troop-members-space-md: 8px;
  --rmva-troop-members-space-lg: 10px;
  --rmva-troop-members-font-sm: 12px;
  --rmva-troop-members-font-md: 13px;
  --rmva-troop-members-radius-md: var(--ui-radius, 0px);
  --rmva-troop-members-radius-pill: var(--ui-radius, 0px);
  --rmva-troop-members-bg-control: var(--medot-canvas, #0d1117);
  --rmva-troop-members-bg-row: var(--medot-surface, #161b22);
  --rmva-troop-members-bg-button: var(--medot-raised, #21262d);
  --rmva-troop-members-border: var(--medot-border, #30363d);
  --rmva-troop-members-text: var(--medot-text-strong, #e6edf3);
  --rmva-troop-members-muted: var(--medot-muted, #8b949e);
  --rmva-troop-members-accent: var(--medot-accent, #58a6ff);
  --rmva-troop-members-focus-ring: rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
  --rmva-troop-members-danger: var(--medot-danger, #f85149);
  display: flex;
  flex-direction: column;
  gap: var(--rmva-troop-members-space-md);
  color: var(--rmva-troop-members-text);
  font-size: var(--rmva-troop-members-font-md);
}

.rmva-troop-members-widget__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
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
.rmva-troop-members-widget__row { position: relative; padding-right: 38px; }
.rmva-troop-members-widget__button--danger { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-troop-members-widget__button--danger:hover, .rmva-troop-members-widget__button--danger:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
