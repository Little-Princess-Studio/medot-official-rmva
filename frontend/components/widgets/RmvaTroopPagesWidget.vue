<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import { useProjectStore } from '@core/store/useProjectStore';
import { readRmvaState, independentGraph } from '../../projectWorkflow';
import { pageGraph } from '../../database/eventPage';
import type { RmvaEventCommand } from '../../eventCommands';
import { isCommandList, troopPageKey } from '../../database/eventDatabaseDrafts';
import { commitDatabaseCommands } from '../../database/eventDatabaseOwner';
import RmvaDatabaseCommandEditor from './RmvaDatabaseCommandEditor.vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const SPAN_LABEL: Readonly<Record<number, string>> = { 0: 'Battle', 1: 'Turn End', 2: 'Moment' };

interface TroopPageRow {
  key: string;
  index: number;
  pageNumber: number;
  span: number;
  spanLabel: string;
  commandCount: number;
}

interface TroopPageValue {
  span: number;
  list?: unknown[];
  [key: string]: unknown;
}

const isTroopPageValue = (value: unknown): value is TroopPageValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value) &&
  'span' in value && typeof value.span === 'number';

const pages = computed(() => Array.isArray(props.modelValue) ? props.modelValue : []);
const deletePage = async (index: number): Promise<void> => {
  if (index < 1) return;
  let origins: unknown[] = [];
  if (rowContext?.row.value.id && pages.value.some(page => !page.__pageOrigin && Number(page.__sourcePageIndex ?? 0) >= 0)) {
    const { state } = await readRmvaState(useProjectStore().project.projectPath);
    const root = independentGraph(state.graphs['Troops.rvdata2']);
    const troop = (Array.isArray(root.items) ? root.items : []).map(value => pageGraph(value)).find(value => Number(value?.ivars?.['@id']) === Number(rowContext?.row.value.id));
    const value = troop?.ivars?.['@pages'];
    origins = value && typeof value === 'object' && 'items' in value && Array.isArray(value.items) ? value.items : [];
  }
  const next = pages.value.map((page, i) => {
    const source = typeof page.__sourcePageIndex === 'number' ? page.__sourcePageIndex : i;
    return { ...page, ...(rowContext ? { __pageKey: troopPageKey(page, i) } : {}), __sourcePageIndex: source, ...(page.__pageOrigin || source < 0 || !origins[source] ? {} : { __pageOrigin: origins[source] }) };
  });
  emit('update:modelValue', next.filter((_, i) => i !== index));
};
const selectedPage = ref<{ readonly rowId: string; readonly pageKey: string } | null>(null);
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const addPage = (): void => {
  emit('update:modelValue', [...pages.value.map((page, index) => ({ ...page, __pageKey: troopPageKey(page, index), __sourcePageIndex: page.__sourcePageIndex ?? index })), { __pageKey: `new-${crypto.randomUUID()}`, __sourcePageIndex: -1, span: 0, condition: { turnEnding: false, turnValid: false, turnA: 0, turnB: 0, enemyValid: false, enemyIndex: 0, enemyHp: 50, actorValid: false, actorId: 1, actorHp: 50, switchValid: false, switchId: 1 }, list: [], __commands: [] }]);
};
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
const rowId = computed(() => {
  const id = rowContext?.row.value.id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
});
const editing = computed(() => {
  const target = selectedPage.value;
  if (!target || target.rowId !== rowId.value) return null;
  const { rowId: id, pageKey } = target;
  const page = pages.value.find((page, index) => isTroopPageValue(page) && troopPageKey(page, index) === pageKey);
  if (!isTroopPageValue(page) || !isCommandList(page.__commands)) return null;
  const basis = JSON.stringify(page.__commands);
  return { key: JSON.stringify([id, pageKey, basis]), id: `troop-${id}-${pageKey}`, commands: page.__commands,
    save: (commands: RmvaEventCommand[]) => commitDatabaseCommands({ table: 'troops', ...target }, basis, commands) };
});
const conditionFields = [
  ['turnEnding', 'Turn end', '回合结束', 'boolean'], ['turnValid', 'Turn condition', '回合条件', 'boolean'], ['turnA', 'First turn', '起始回合', 'number'], ['turnB', 'Interval', '间隔回合', 'number'],
  ['enemyValid', 'Enemy HP condition', '敌人HP条件', 'boolean'], ['enemyIndex', 'Enemy index (0-based)', '敌人序号（从0开始）', 'number'], ['enemyHp', 'Enemy HP %', '敌人HP百分比', 'number'],
  ['actorValid', 'Actor HP condition', '角色HP条件', 'boolean'], ['actorId', 'Actor ID', '角色ID', 'number'], ['actorHp', 'Actor HP %', '角色HP百分比', 'number'],
  ['switchValid', 'Switch condition', '开关条件', 'boolean'], ['switchId', 'Switch ID', '开关ID', 'number']
] as const;
const condition = (index: number): Record<string, unknown> => {
  const page = pages.value[index];
  return page?.condition && typeof page.condition === 'object' ? page.condition : {};
};
const updateCondition = (index: number, key: string, event: Event): void => {
  if (!(event.target instanceof HTMLInputElement)) return;
  const value = event.target.type === 'checkbox' ? event.target.checked : Number(event.target.value);
  emit('update:modelValue', pages.value.map((page, i) => i === index ? { ...page, condition: { ...condition(index), [key]: value } } : page));
};

const rows = computed<TroopPageRow[]>(() => {
  return pages.value.flatMap((page, index) => {
    if (!isTroopPageValue(page)) return [];
    return [{
      key: troopPageKey(page, index),
      index,
      pageNumber: index + 1,
      span: page.span,
      spanLabel: SPAN_LABEL[page.span] ?? `#${page.span}`,
      commandCount: isCommandList(page.__commands) ? page.__commands.length : Array.isArray(page.list) ? page.list.length : 0
    }];
  });
});

const updateSpan = (index: number, newSpan: number): void => {
  emit('update:modelValue', pages.value.map((page, pageIndex) =>
    pageIndex === index ? { ...page, span: newSpan } : page
  ));
};

const handleSpanChange = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;

  updateSpan(index, Number(target.value));
};
</script>

<template>
  <div
    class="rmva-troop-pages-widget"
    :data-field="field.name"
  >
    <button
      type="button"
      @click="addPage"
    >
      {{ chinese ? '新增战斗事件页' : 'New battle event page' }}
    </button>
    <RmvaDatabaseCommandEditor
      v-if="editing"
      :key="editing.key"
      :commands="editing.commands"
      :event-id="editing.id"
      :commit="editing.save"
      @close="selectedPage = null"
    />
    <div
      v-for="row in rows"
      :key="row.key"
      class="rmva-troop-pages-widget__row"
    >
      <button
        v-if="row.index > 0"
        type="button"
        class="rmva-troop-pages-widget__delete"
        :aria-label="chinese ? `删除事件页 ${row.pageNumber}` : `Delete event page ${row.pageNumber}`"
        :title="$t('common.remove')"
        @click="deletePage(row.index)"
      >
        ×
      </button>
      <span class="rmva-troop-pages-widget__title">Page {{ row.pageNumber }}</span>
      <label class="rmva-troop-pages-widget__span">
        <span class="rmva-troop-pages-widget__label">span</span>
        <select
          class="rmva-troop-pages-widget__select"
          :aria-label="`Page ${row.pageNumber} span`"
          :data-page-index="row.index"
          :value="row.span"
          @change="handleSpanChange(row.index, $event)"
        >
          <option
            v-for="(label, value) in SPAN_LABEL"
            :key="value"
            :value="value"
          >
            {{ label }}
          </option>
        </select>
      </label>
      <span class="rmva-troop-pages-widget__meta">span: {{ row.spanLabel }}</span>
      <span class="rmva-troop-pages-widget__chip">{{ row.commandCount }} commands</span>
      <button
        type="button"
        @click="selectedPage = rowId === null ? null : { rowId, pageKey: row.key }"
      >
        {{ chinese ? '编辑战斗事件' : 'Edit battle event' }}
      </button>
      <div class="rmva-troop-pages-widget__conditions">
        <label
          v-for="[key, en, zh, type] in conditionFields"
          :key="key"
        >
          <span>{{ chinese ? zh : en }}</span>
          <input
            :type="type === 'boolean' ? 'checkbox' : 'number'"
            :checked="condition(row.index)[key] === true"
            :value="Number(condition(row.index)[key] ?? 0)"
            @change="updateCondition(row.index, key, $event)"
          >
        </label>
      </div>
    </div>
    <p
      v-if="rows.length === 0"
      class="rmva-troop-pages-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-troop-pages-widget__delete { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; cursor: pointer; }
.rmva-troop-pages-widget__delete:hover, .rmva-troop-pages-widget__delete:focus-visible { color: var(--medot-danger, #f85149); background: var(--medot-raised, #21262d); outline: 1px solid var(--medot-danger, #f85149); }
.rmva-troop-pages-widget__conditions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; }
.rmva-troop-pages-widget__conditions label { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.rmva-troop-pages-widget__conditions input { color: var(--medot-text-strong, #e6edf3); background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border, #30363d); padding: 6px; }
.rmva-troop-pages-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-troop-pages-widget__row {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 7px 38px 7px 10px;
}

.rmva-troop-pages-widget__title {
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 600;
}

.rmva-troop-pages-widget__span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.rmva-troop-pages-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.rmva-troop-pages-widget__select {
  box-sizing: border-box;
  min-width: 118px;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 6px 10px;
  font-size: 13px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-troop-pages-widget__select:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-troop-pages-widget__meta {
  color: var(--medot-muted, #8b949e);
}

.rmva-troop-pages-widget__chip {
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 600;
}

.rmva-troop-pages-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}
</style>
