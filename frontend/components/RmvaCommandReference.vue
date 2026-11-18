<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { i18n } from '@core/i18n';
import type { CommandOption } from '../database/commandEditing/types';
import { readRmvaState } from '../projectWorkflow';
import { resolveEventIdentities, type RmvaEventIdentityState } from '../eventIdentity';
import RmvaCommandMapPreview from './RmvaCommandMapPreview.vue';

const props = defineProps<{ source: string; modelValue: unknown; specials?: readonly CommandOption[]; labels?: readonly string[]; troopId?: number }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void }>();
const database = useDatabaseStore();
const project = useProjectStore();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const text = (en: string, zh: string): string => chinese.value ? zh : en;

const search = ref('');
const mapSearch = ref('');
const eventSearch = ref('');
const collapsedMaps = ref<ReadonlySet<string>>(new Set<string>());
const mapDialog = ref<HTMLDialogElement | null>(null);
const eventDialog = ref<HTMLDialogElement | null>(null);
const mapDialogOpen = ref(false);
const eventDialogOpen = ref(false);
const draftMap = ref<number | undefined>(undefined);
const draftEvent = ref<number | undefined>(undefined);
const eventIdState = ref<RmvaEventIdentityState>({ eventIds: {}, mapIds: {} });
let eventIdentityGeneration = 0;

async function loadEventIdentities(): Promise<void> {
  const path = project.project.projectPath;
  if (!path) { eventIdState.value = { eventIds: {}, mapIds: {} }; return; }
  const generation = ++eventIdentityGeneration;
  try {
    const { state } = await readRmvaState(path);
    if (generation === eventIdentityGeneration) eventIdState.value = { eventIds: state.eventIds, mapIds: state.mapIds };
  } catch (cause: unknown) {
    if (generation !== eventIdentityGeneration) return;
    eventIdState.value = { eventIds: {}, mapIds: {} };
    console.error('[RmvaCommandReference] Native event identities:', cause);
  }
}
watch(() => [project.project.projectPath, project.currentMapId, props.source], () => {
  if (props.source === 'events') void loadEventIdentities();
}, { immediate: true });

const isMapSource = computed(() => props.source === 'maps');
const isEventSource = computed(() => props.source === 'events');

function numericValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

interface MapRow {
  readonly key: string;
  readonly value: number;
  readonly name: string;
  readonly parentId: string;
  readonly order: number;
}
interface MapTreeNode {
  readonly row: MapRow;
  readonly children: MapTreeNode[];
}
interface MapTreeEntry {
  readonly row: MapRow;
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly open: boolean;
}
interface EventRow {
  readonly key: string;
  readonly value: number;
  readonly label: string;
  readonly created: boolean;
}

function hasParentCycle(row: MapRow, byKey: ReadonlyMap<string, MapRow>): boolean {
  const seen = new Set<string>([row.key]);
  let current = row.parentId;
  while (current) {
    if (seen.has(current)) return true;
    seen.add(current);
    const parent = byKey.get(current);
    if (!parent) return false;
    current = parent.parentId;
  }
  return false;
}

function buildMapTree(rows: readonly MapRow[]): MapTreeNode[] {
  const byKey = new Map(rows.map(row => [row.key, row]));
  const nodes = new Map<string, MapTreeNode>();
  for (const row of rows) nodes.set(row.key, { row, children: [] });
  const roots: MapTreeNode[] = [];
  for (const row of rows) {
    const node = nodes.get(row.key);
    if (!node) continue;
    const parent = row.parentId && row.parentId !== row.key ? nodes.get(row.parentId) : undefined;
    if (parent && !hasParentCycle(row, byKey)) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: readonly MapTreeNode[]): MapTreeNode[] => [...list]
    .sort((a, b) => a.row.order - b.row.order || a.row.name.localeCompare(b.row.name))
    .map(node => ({ row: node.row, children: sort(node.children) }));
  return sort(roots);
}

function filterMapTree(nodes: readonly MapTreeNode[], query: string): MapTreeNode[] {
  if (!query) return [...nodes];
  const result: MapTreeNode[] = [];
  for (const node of nodes) {
    const matches = `${node.row.name} ${node.row.key} ${node.row.value}`.toLowerCase().includes(query);
    const children = matches ? [...node.children] : filterMapTree(node.children, query);
    if (matches || children.length > 0) result.push({ row: node.row, children });
  }
  return result;
}

const mapRows = computed<MapRow[]>(() => Object.entries(project.project.maps).flatMap(([key, map]) => {
  const value = typeof map.formatData?.rmvaMapId === 'number' ? map.formatData.rmvaMapId : Number(key);
  if (!Number.isFinite(value)) return [];
  return [{
    key,
    value,
    name: String(map.name ?? key),
    parentId: typeof map.parentId === 'string' ? map.parentId : '',
    order: typeof map.order === 'number' ? map.order : 0
  }];
}));
const mapTree = computed(() => buildMapTree(mapRows.value));
const visibleMapTree = computed(() => filterMapTree(mapTree.value, mapSearch.value.trim().toLowerCase()));
const draftMapRow = computed(() => mapRows.value.find(row => row.value === draftMap.value));
const draftMapKey = computed(() => draftMapRow.value?.key);
const missingMapValue = computed<number | undefined>(() => {
  const value = draftMap.value;
  if (value === undefined) return undefined;
  return mapRows.value.some(row => row.value === value) ? undefined : value;
});
const mapButtonLabel = computed(() => {
  const value = numericValue(props.modelValue);
  if (value === undefined) return text('Select map', '选择地图');
  const row = mapRows.value.find(entry => entry.value === value);
  return row ? `${row.name} [${row.value}]` : `${text('Missing', '未找到')} [${value}]`;
});
const draftMapLabel = computed(() => {
  const value = draftMap.value;
  if (value === undefined) return text('No selection', '未选择');
  const row = draftMapRow.value;
  return row ? `${row.name} [${row.value}]` : `${text('Missing', '未找到')} [${value}]`;
});

const eventRows = computed<EventRow[]>(() => {
  const map = project.project.maps[project.currentMapId];
  const events = map?.events;
  if (!events || typeof events !== 'object') return [];
  const specialValues = new Set((props.specials ?? [])
    .map(option => numericValue(option.value))
    .filter((value): value is number => value !== undefined));
  return resolveEventIdentities(eventIdState.value, project.currentMapId, map?.formatData?.rmvaMapId, events)
    .filter(row => !specialValues.has(row.eventId))
    .map(row => {
      const name = row.name ?? text('Event', '事件');
      const editorKey = row.imported ? '' : ` · ${row.key}`;
      return { key: row.key, value: row.eventId, label: `${name}${editorKey} [${row.eventId}] · (${row.x}, ${row.y})`, created: !row.imported };
    });
});
const visibleEventRows = computed(() => {
  const query = eventSearch.value.trim().toLowerCase();
  return query ? eventRows.value.filter(row => row.label.toLowerCase().includes(query)) : eventRows.value;
});
const visibleSpecials = computed(() => {
  const query = eventSearch.value.trim().toLowerCase();
  const specials = props.specials ?? [];
  return query ? specials.filter(option => option.label.toLowerCase().includes(query)) : specials;
});
const missingEventValue = computed<number | undefined>(() => {
  const value = draftEvent.value;
  if (value === undefined) return undefined;
  if ((props.specials ?? []).some(option => numericValue(option.value) === value)) return undefined;
  return eventRows.value.some(row => row.value === value) ? undefined : value;
});
const eventButtonLabel = computed(() => {
  const value = numericValue(props.modelValue);
  if (value === undefined) return text('Select event', '选择事件');
  const special = (props.specials ?? []).find(option => numericValue(option.value) === value);
  if (special) return special.label;
  const row = eventRows.value.find(entry => entry.value === value);
  return row ? row.label : `${text('Missing', '未找到')} [${value}]`;
});
const draftEventLabel = computed(() => {
  const value = draftEvent.value;
  if (value === undefined) return text('No selection', '未选择');
  const special = (props.specials ?? []).find(option => numericValue(option.value) === value);
  if (special) return special.label;
  const row = eventRows.value.find(entry => entry.value === value);
  return row ? row.label : `${text('Missing', '未找到')} [${value}]`;
});
const draftEventKey = computed(() => eventRows.value.find(row => row.value === draftEvent.value)?.key ?? null);

const options = computed<CommandOption[]>(() => {
  if (isMapSource.value || isEventSource.value) return [];
  const special = [...(props.specials ?? [])];
  let rows: CommandOption[] = [];
  if (props.source === 'labels') rows = [...new Set(props.labels ?? [])].map(label => ({ value: label, label }));
  else if (props.source === 'pictures') rows = Array.from({ length: 100 }, (_, index) => ({ value: index + 1, label: `${text('Picture', '图片')} ${index + 1}` }));
  else if (props.source === 'switches' || props.source === 'variables') {
    const names = database.getRow('system', '1')?.[props.source];
    if (Array.isArray(names)) rows = names.map((name, index) => ({ value: index + 1, label: `${String(name || '(unnamed)')} [${index + 1}]` }));
  } else if (props.source === 'troopMembers') {
    const members = database.getRow('troops', String(props.troopId ?? ''))?.members;
    if (Array.isArray(members)) rows = members.flatMap((member, index) => {
      if (!member || typeof member !== 'object') return [];
      const id = 'enemyId' in member ? member.enemyId : 'enemy_id' in member ? member.enemy_id : undefined;
      if (id === undefined) return [];
      const enemy = database.getRow('enemies', String(id));
      return [{ value: index, label: `${String(enemy?.name ?? 'Enemy')} [${index + 1}]` }];
    });
    else rows = Array.from({ length: 8 }, (_, index) => ({ value: index, label: `${text('Enemy slot', '敌人位置')} ${index + 1}` }));
  } else rows = Object.entries(database.database[props.source] ?? {}).flatMap(([id, row]) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
    return [{ value: Number(id), label: `${String('name' in row ? row.name : id)} [${id}]` }];
  });
  const all = [...special, ...rows.filter(row => !special.some(option => option.value === row.value))];
  if (props.modelValue !== undefined && !all.some(option => option.value === props.modelValue)) all.unshift({ value: typeof props.modelValue === 'string' ? props.modelValue : Number(props.modelValue), label: `${text('Missing', '未找到')} [${String(props.modelValue)}]` });
  return all;
});
const filtered = computed(() => options.value.filter(option => option.value === props.modelValue || option.label.toLowerCase().includes(search.value.toLowerCase())));

function select(event: Event): void {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const value = event.target.value;
  const selected = options.value.find(option => String(option.value) === value);
  if (selected) emit('update:modelValue', selected.value);
}

function mapOpen(key: string): boolean {
  return mapSearch.value.trim().length > 0 || !collapsedMaps.value.has(key);
}
function toggleMap(key: string): void {
  const next = new Set(collapsedMaps.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsedMaps.value = next;
}
const visibleMapRows = computed<MapTreeEntry[]>(() => {
  const flatten = (nodes: readonly MapTreeNode[], depth: number): MapTreeEntry[] => nodes.flatMap(node => {
    const hasChildren = node.children.length > 0;
    const open = hasChildren && mapOpen(node.row.key);
    return [{ row: node.row, depth, hasChildren, open }, ...(open ? flatten(node.children, depth + 1) : [])];
  });
  return flatten(visibleMapTree.value, 0);
});

function showDialog(dialog: HTMLDialogElement | null): void {
  if (dialog && !dialog.open) dialog.showModal();
}
async function openMapDialog(): Promise<void> {
  draftMap.value = numericValue(props.modelValue);
  mapSearch.value = '';
  mapDialogOpen.value = true;
  await nextTick();
  showDialog(mapDialog.value);
}
async function openEventDialog(): Promise<void> {
  draftEvent.value = numericValue(props.modelValue);
  eventSearch.value = '';
  eventDialogOpen.value = true;
  void loadEventIdentities();
  await nextTick();
  showDialog(eventDialog.value);
}
function closeMapDialog(): void {
  mapDialog.value?.close();
}
function closeEventDialog(): void {
  eventDialog.value?.close();
}
function applyMap(): void {
  if (draftMap.value === undefined) return;
  emit('update:modelValue', draftMap.value);
  closeMapDialog();
}
function applyEvent(): void {
  if (draftEvent.value === undefined) return;
  emit('update:modelValue', draftEvent.value);
  closeEventDialog();
}
function selectSpecial(value: CommandOption['value']): void {
  const numeric = numericValue(value);
  if (numeric !== undefined) draftEvent.value = numeric;
}
function selectEventMarker(eventId: string): void {
  const row = eventRows.value.find(candidate => candidate.key === eventId);
  if (row) draftEvent.value = row.value;
}
</script>

<template>
  <div class="command-reference">
    <template v-if="isMapSource">
      <button
        type="button"
        class="command-reference__selected"
        :title="mapButtonLabel"
        @click="openMapDialog"
      >
        <span class="command-reference__name">{{ mapButtonLabel }}</span>
        <span class="command-reference__hint">{{ text('Change', '更改') }}</span>
      </button>
    </template>
    <template v-else-if="isEventSource">
      <button
        type="button"
        class="command-reference__selected"
        :title="eventButtonLabel"
        @click="openEventDialog"
      >
        <span class="command-reference__name">{{ eventButtonLabel }}</span>
        <span class="command-reference__hint">{{ text('Change', '更改') }}</span>
      </button>
    </template>
    <template v-else>
      <input
        v-model="search"
        type="search"
        :aria-label="text('Search', '搜索')"
        :placeholder="text('Search', '搜索')"
      >
      <select
        :value="String(modelValue ?? '')"
        @change="select"
      >
        <option
          v-for="option in filtered"
          :key="String(option.value)"
          :value="String(option.value)"
        >
          {{ option.label }}
        </option>
      </select>
    </template>

    <dialog
      ref="mapDialog"
      class="reference-dialog"
      :aria-label="text('Select map', '选择地图')"
      @cancel.prevent="closeMapDialog"
      @close="mapDialogOpen = false"
    >
      <header class="reference-dialog__header">
        <strong>{{ text('Select map', '选择地图') }}</strong>
        <button
          type="button"
          @click="closeMapDialog"
        >
          {{ text('Close', '关闭') }}
        </button>
      </header>
      <div
        v-if="mapDialogOpen"
        class="reference-dialog__body"
      >
        <div class="reference-dialog__list">
          <input
            v-model="mapSearch"
            type="search"
            class="reference-dialog__search"
            :aria-label="text('Search maps', '搜索地图')"
            :placeholder="text('Search maps', '搜索地图')"
          >
          <div class="map-tree">
            <div
              v-for="entry in visibleMapRows"
              :key="entry.row.key"
              class="map-tree__row"
              :class="{ 'map-tree__row--selected': entry.row.value === draftMap }"
              :style="{ paddingLeft: `${entry.depth * 16 + 4}px` }"
            >
              <button
                v-if="entry.hasChildren"
                type="button"
                class="map-tree__toggle"
                :aria-expanded="entry.open"
                :aria-label="entry.open ? text('Collapse', '折叠') : text('Expand', '展开')"
                @click="toggleMap(entry.row.key)"
              >
                {{ entry.open ? '−' : '+' }}
              </button>
              <span
                v-else
                class="map-tree__toggle map-tree__toggle--empty"
                aria-hidden="true"
              />
              <button
                type="button"
                class="map-tree__select"
                :aria-pressed="entry.row.value === draftMap"
                @click="draftMap = entry.row.value"
              >
                <span class="map-tree__name">{{ entry.row.name }}</span>
                <span class="map-tree__id">[{{ entry.row.value }}]</span>
              </button>
            </div>
            <div
              v-if="missingMapValue !== undefined"
              class="map-tree__row map-tree__row--selected"
            >
              <span
                class="map-tree__toggle map-tree__toggle--empty"
                aria-hidden="true"
              />
              <button
                type="button"
                class="map-tree__select"
                aria-pressed="true"
                @click="draftMap = missingMapValue"
              >
                <span class="map-tree__name">{{ text('Missing', '未找到') }}</span>
                <span class="map-tree__id">[{{ missingMapValue }}]</span>
              </button>
            </div>
            <p
              v-if="visibleMapRows.length === 0 && missingMapValue === undefined"
              class="reference-dialog__empty"
            >
              {{ text('No maps', '没有地图') }}
            </p>
          </div>
        </div>
        <div class="reference-dialog__preview">
          <RmvaCommandMapPreview
            :map-key="draftMapKey"
            :label="text('Selected map preview', '所选地图预览')"
          />
        </div>
      </div>
      <footer class="reference-dialog__footer">
        <span class="reference-dialog__summary">{{ draftMapLabel }}</span>
        <button
          type="button"
          @click="closeMapDialog"
        >
          {{ text('Cancel', '取消') }}
        </button>
        <button
          type="button"
          class="reference-dialog__apply"
          :disabled="draftMap === undefined"
          @click="applyMap"
        >
          {{ text('Apply', '确定') }}
        </button>
      </footer>
    </dialog>

    <dialog
      ref="eventDialog"
      class="reference-dialog"
      :aria-label="text('Select event', '选择事件')"
      @cancel.prevent="closeEventDialog"
      @close="eventDialogOpen = false"
    >
      <header class="reference-dialog__header">
        <strong>{{ text('Select event', '选择事件') }}</strong>
        <button
          type="button"
          @click="closeEventDialog"
        >
          {{ text('Close', '关闭') }}
        </button>
      </header>
      <div
        v-if="eventDialogOpen"
        class="reference-dialog__body"
      >
        <div class="reference-dialog__list">
          <input
            v-model="eventSearch"
            type="search"
            class="reference-dialog__search"
            :aria-label="text('Search events', '搜索事件')"
            :placeholder="text('Search events', '搜索事件')"
          >
          <div class="event-list">
            <button
              v-for="option in visibleSpecials"
              :key="`special-${option.value}`"
              type="button"
              class="event-list__row"
              :class="{ 'event-list__row--selected': draftEvent === numericValue(option.value) }"
              :aria-pressed="draftEvent === numericValue(option.value)"
              @click="selectSpecial(option.value)"
            >
              <span class="event-list__name">{{ option.label }}</span>
              <span class="event-list__meta">{{ text('Special', '特殊') }}</span>
            </button>
            <button
              v-for="row in visibleEventRows"
              :key="`event-${row.key}`"
              type="button"
              class="event-list__row"
              :class="{ 'event-list__row--selected': draftEvent === row.value }"
              :aria-pressed="draftEvent === row.value"
              @click="draftEvent = row.value"
            >
              <span class="event-list__name">{{ row.label }}</span>
              <span
                v-if="row.created"
                class="event-list__meta"
              >{{ text('New', '新建') }}</span>
            </button>
            <div
              v-if="missingEventValue !== undefined"
              class="event-list__row event-list__row--selected"
            >
              <span class="event-list__name">{{ text('Missing', '未找到') }} [{{ missingEventValue }}]</span>
            </div>
            <p
              v-if="visibleSpecials.length === 0 && visibleEventRows.length === 0 && missingEventValue === undefined"
              class="reference-dialog__empty"
            >
              {{ text('No events', '没有事件') }}
            </p>
          </div>
        </div>
        <div class="reference-dialog__preview">
          <RmvaCommandMapPreview
            :map-key="project.currentMapId"
            show-events
            :selected-event-id="draftEventKey"
            :label="text('Current map events', '当前地图事件')"
            @select-event="selectEventMarker"
          />
        </div>
      </div>
      <footer class="reference-dialog__footer">
        <span class="reference-dialog__summary">{{ draftEventLabel }}</span>
        <button
          type="button"
          @click="closeEventDialog"
        >
          {{ text('Cancel', '取消') }}
        </button>
        <button
          type="button"
          class="reference-dialog__apply"
          :disabled="draftEvent === undefined"
          @click="applyEvent"
        >
          {{ text('Apply', '确定') }}
        </button>
      </footer>
    </dialog>
  </div>
</template>

<style scoped>
.command-reference { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.command-reference input { flex: 1 1 100px; }
.command-reference select { flex: 2 1 180px; }
input, select { min-width: 0; min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
.command-reference__selected { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; text-align: left; cursor: pointer; }
.command-reference__selected:hover { border-color: var(--medot-accent, #58a6ff); }
.command-reference__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.command-reference__hint { flex: none; color: var(--medot-muted, #8b949e); font-size: 12px; }
.reference-dialog { width: min(1100px, calc(100vw - 40px)); height: min(820px, calc(100dvh - 40px)); box-sizing: border-box; padding: 0; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); }
.reference-dialog[open] { display: flex; flex-direction: column; }
.reference-dialog::backdrop { background: rgba(0, 0, 0, .7); }
.reference-dialog__header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; }
.reference-dialog__header strong { overflow-wrap: anywhere; }
.reference-dialog__header button { min-height: 28px; padding: 4px 10px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.reference-dialog__body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(240px, 340px) minmax(0, 1fr); gap: 16px; padding: 16px; }
.reference-dialog__list { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.reference-dialog__search { width: 100%; box-sizing: border-box; }
.map-tree, .event-list { flex: 1; min-height: 0; overflow: auto; border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); background: var(--medot-canvas, #0d1117); padding: 4px; }
.map-tree__row { display: flex; align-items: center; gap: 2px; border-radius: var(--ui-radius, 0px); }
.map-tree__row--selected { background: rgb(var(--medot-accent-rgb, 88 166 255) / .18); box-shadow: inset 0 0 0 1px var(--medot-accent, #58a6ff); }
.map-tree__toggle { flex: none; width: 22px; height: 22px; padding: 0; background: transparent; border: 0; color: var(--medot-muted, #8b949e); cursor: pointer; font: inherit; line-height: 1; border-radius: var(--ui-radius, 0px); }
.map-tree__toggle:hover { background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); }
.map-tree__toggle--empty { pointer-events: none; }
.map-tree__select { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; padding: 4px 6px; background: transparent; border: 0; color: var(--medot-text-strong, #e6edf3); font: inherit; text-align: left; cursor: pointer; border-radius: var(--ui-radius, 0px); }
.map-tree__select:hover { background: var(--medot-raised, #21262d); }
.map-tree__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.map-tree__id { flex: none; color: var(--medot-muted, #8b949e); font-size: 12px; }
.event-list__row { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 6px 8px; background: transparent; border: 0; border-radius: var(--ui-radius, 0px); color: var(--medot-text-strong, #e6edf3); font: inherit; text-align: left; cursor: pointer; }
.event-list__row:hover { background: var(--medot-raised, #21262d); }
.event-list__row--selected { background: rgb(var(--medot-accent-rgb, 88 166 255) / .18); box-shadow: inset 0 0 0 1px var(--medot-accent, #58a6ff); }
.event-list__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.event-list__meta { flex: none; color: var(--medot-muted, #8b949e); font-size: 12px; }
.reference-dialog__preview { min-width: 0; min-height: 0; overflow: auto; padding: 12px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); }
.reference-dialog__footer { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--medot-border, #30363d); flex: none; }
.reference-dialog__summary { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--medot-muted, #8b949e); }
.reference-dialog__footer button { min-height: 30px; padding: 5px 12px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.reference-dialog__footer button:hover:not(:disabled) { border-color: var(--medot-accent, #58a6ff); }
.reference-dialog__footer button:disabled { opacity: .45; cursor: default; }
.reference-dialog__footer button.reference-dialog__apply { background: var(--medot-success-solid, #238636); border-color: var(--medot-success-hover, #2ea043); }
.reference-dialog__footer button.reference-dialog__apply:hover:not(:disabled) { background: var(--medot-success-hover, #2ea043); }
.reference-dialog__empty { margin: 8px; color: var(--medot-muted, #8b949e); }
@media (max-width: 760px) {
  .reference-dialog__body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(160px, 40%) minmax(0, 1fr); }
}
</style>
