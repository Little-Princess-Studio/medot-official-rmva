<script setup lang="ts">
/**
 * Read-only, RMVA-style command list for the native event logic editor.
 *
 * The parent owns the modal, header, save/close actions and the view toggle; this
 * component only renders the CURRENT graph as the flat command list the export
 * boundary would produce. `flowToCommandList` is the authoritative inverse
 * (structural If/Choices/Loop/Battle nodes expand back into their sibling rows,
 * rich nodes expand back into their retained runs), so execution order,
 * indentation, branch rows, continuation rows and multi-line script text all
 * match what a graph edit actually means.
 *
 * Nothing here mutates the flow: the projection is pure and re-runs when the
 * parent swaps in a new `{ nodes, edges }` pair. A malformed graph surfaces a
 * visible conversion error instead of an empty list, and an event with no
 * commands (only the Start node) surfaces an explicit empty state.
 */
import { computed, ref, nextTick, watch } from 'vue';
import RmvaRubyCode from './RmvaRubyCode.vue';
import type { NodeDefinition } from '@core/plugins/types';
import { rmvaNodeDefinitions } from '../nodes/registerRmvaNodes';
import { commandRunForNode } from '../database/commandEditing/insertion';
import { i18n } from '@core/i18n';
import type { LogicFlow } from '@core/types/event';
import { commandListToFlow, flowToCommandList } from '../database/eventConvert';
import { commandDefinition } from '../database/commandEditing/definition';
import { commandOwner, commandRange, duplicateCommandRange } from '../database/commandEditing/sequenceEditing';
import type { RmvaEventCommand } from '../eventCommands';
import RmvaCommandEditor from './RmvaCommandEditor.vue';
import {
  describeEventCommands,
  eventCommandDisplayLabel,
  type EventCommandDisplayRow,
  type EventCommandLocale
} from '../database/eventCommandDisplay';

defineOptions({ name: 'RmvaLegacyEventView' });

const props = defineProps<{
  /** The live graph from the parent editor; read-only for this view. */
  readonly flow: LogicFlow;
}>();
const emit = defineEmits<{ (event: 'update-flow', flow: LogicFlow): void }>();
const editing = ref<number | null>(null);
const listContainer = ref<HTMLElement | null>(null);
const commands = computed(() => flowToCommandList(props.flow));
const dialog = ref<HTMLDialogElement | null>(null);
const parameterDialog = ref<HTMLDialogElement | null>(null);
const insertionIndex = ref<number | null>(null);
const draftCommands = ref<RmvaEventCommand[] | null>(null);
const search = ref('');
const menu = ref<HTMLElement | null>(null);
const menuIndex = ref<number | null>(null);
const menuPosition = ref({ x: 0, y: 0 });
const menuActions = computed(() => locale.value === 'zh-CN' ? ['编辑指令','复制指令','插入指令','删除指令'] : ['Edit command','Copy command','Insert command','Delete command']);
const menuIcons = ['M11 3l2 2-7 7-3 1 1-3z M10 4l2 2','M6 6h7v7H6z M3 10V3h7','M8 3v10 M3 8h10','M3 4h10 M6 2h4 M4 4l1 10h6l1-10 M7 6v6 M9 6v6'];
const commandPage = ref(0);
const pageSize = 24;
async function openMenu(event: MouseEvent | KeyboardEvent, index: number | null): Promise<void> {
  menuIndex.value = index;
  const rect = event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
  menuPosition.value = { x: event instanceof MouseEvent ? event.clientX : rect?.left ?? 8, y: event instanceof MouseEvent ? event.clientY : rect?.bottom ?? 8 };
  await nextTick();
  menu.value?.showPopover();
  const bounds = menu.value?.getBoundingClientRect();
  if (bounds) menuPosition.value = { x: Math.max(8,Math.min(menuPosition.value.x,window.innerWidth-bounds.width-8)), y: Math.max(8,Math.min(menuPosition.value.y,window.innerHeight-bounds.height-8)) };
  menu.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
}
function menuAction(action: number): void {
  const index = menuIndex.value;
  menu.value?.hidePopover();
  if (action === 2) { insertCommand(index === null ? (commands.value[commands.value.length-1]?.code === 0 ? commands.value.length-1 : commands.value.length) : insertionBefore(index)); return; }
  if (index === null) return;
  if (action === 0) { editing.value = commandOwner(commands.value,index); insertionIndex.value = null; draftCommands.value = null; void openDialog(); }
  if (action === 1) applyCommands(duplicateCommandRange(commands.value,index));
  if (action === 3) { const { start,end } = commandRange(commands.value,index); applyCommands([...commands.value.slice(0,start),...commands.value.slice(end)]); }
}
function menuKeys(event: KeyboardEvent): void {
  if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const buttons = [...(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  const current = buttons.findIndex(button => button === document.activeElement);
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
  buttons[index]?.focus();
}
const insertableNodes = rmvaNodeDefinitions().filter(node => node.type !== 'rmva.command');
const candidates = computed(() => insertableNodes.map(node => ({ node, run: commandRunForNode(node) }))
  .filter(entry => entry.run.length > 0 && `${entry.node.name} ${eventCommandDisplayLabel(entry.run[0].code, locale.value)}`.toLowerCase().includes(search.value.toLowerCase())));
const pageCount = computed(() => Math.max(1,Math.ceil(candidates.value.length / pageSize)));
const pageCandidates = computed(() => candidates.value.slice(commandPage.value * pageSize,(commandPage.value + 1) * pageSize));
watch(search, () => { commandPage.value = 0; });
async function openDialog(): Promise<void> { await nextTick(); (insertionIndex.value !== null ? dialog.value : parameterDialog.value)?.showModal(); }
function closeParameters(): void { parameterDialog.value?.close(); editing.value = null; draftCommands.value = null; }
function closeDialog(): void { closeParameters(); dialog.value?.close(); insertionIndex.value = null; }
function insertCommand(index: number): void {
  insertionIndex.value = index; editing.value = null; draftCommands.value = null; search.value = ''; commandPage.value = 0; void openDialog();
}
function chooseCommand(node: NodeDefinition): void {
  const index = insertionIndex.value;
  if (index === null) return;
  const target = commands.value[index];
  const indent = (target?.indent ?? 0) + (target && [411,412,413,402,403,404,601,602,603,604].includes(target.code) ? 1 : 0);
  const run = commandRunForNode(node).map(command => ({ ...command, indent: command.indent + indent }));
  const position = target && [402,403,601,602,603,411].includes(target.code) ? index + 1 : index;
  draftCommands.value = [...commands.value.slice(0,position), ...run, ...commands.value.slice(position)];
  editing.value = position;
  void nextTick(() => parameterDialog.value?.showModal());
}
function insertionBefore(index: number): number {
  return [401,405,408,505,605,655].includes(commands.value[index].code) ? commandOwner(commands.value,index) : index;
}

function editCommand(row: EventCommandDisplayRow): void {
  const index = commandOwner(commands.value, Number(row.key.split(':')[0]));
  editing.value = index;
  insertionIndex.value = null; draftCommands.value = null; void openDialog();
}

function applyCommands(next: RmvaEventCommand[]): void {
  const flow = commandListToFlow(next);
  const previousPositions = new Map(props.flow.nodes.map(node => [node.id, node.position]));
  for (const node of flow.nodes) node.position = previousPositions.get(node.id) ?? node.position;
  emit('update-flow', flow);
  closeDialog();
}

const COPY = {
  en: {
    empty: 'This event has no commands yet.',
    errorTitle: 'Unable to read this event as a command list.',
    invalidFlow: 'The event graph is missing its nodes or edges.',
    listLabel: (count: number) => `Event command list, ${count} ${count === 1 ? 'row' : 'rows'}`,
    scriptLabel: 'Script body'
  },
  'zh-CN': {
    empty: '此事件还没有任何指令。',
    errorTitle: '无法将此事件读取为指令列表。',
    invalidFlow: '事件图缺少节点或连线。',
    listLabel: (count: number) => `事件指令列表，共 ${count} 行`,
    scriptLabel: '脚本内容'
  }
} as const;

const locale = computed<EventCommandLocale>(() =>
  i18n.global.locale.value === 'zh-CN' ? 'zh-CN' : 'en'
);
const copy = computed(() => COPY[locale.value]);

interface Projection {
  readonly rows: readonly EventCommandDisplayRow[];
  readonly error: string | null;
}

/**
 * Project the live graph into display rows. `flowToCommandList` is defensive but
 * a parent-supplied partial graph (or a future node shape it does not know) can
 * still fail; the failure must be visible rather than silently rendering an
 * empty event.
 */
function projectFlow(flow: LogicFlow | null | undefined, activeLocale: EventCommandLocale): Projection {
  if (flow === null || typeof flow !== 'object' || !Array.isArray(flow.nodes) || !Array.isArray(flow.edges)) {
    return { rows: [], error: COPY[activeLocale].invalidFlow };
  }
  try {
    return { rows: describeEventCommands(flowToCommandList(flow), activeLocale), error: null };
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const projection = computed<Projection>(() => projectFlow(props.flow, locale.value));

/** RMVA prefixes command rows with a diamond and continuation rows with a colon. */
function markerFor(row: EventCommandDisplayRow): string {
  return row.kind === 'continuation' ? '：' : '◆';
}

/** Continuation rows repeat the header's label, so only their payload is shown. */
function showLabel(row: EventCommandDisplayRow): boolean {
  return row.kind !== 'continuation';
}

function rowPadding(indent: number): string {
  return `${indent * 20 + 8}px`;
}

function scriptText(row: EventCommandDisplayRow): string {
  return row.lines.join('\n');
}
</script>

<template>
  <div
    ref="listContainer"
    class="rmva-legacy-event-view"
    @contextmenu.self.prevent="openMenu($event, null)"
  >
    <div
      ref="menu"
      popover="auto"
      class="legacy-context-menu"
      role="menu"
      :style="{ left: `${menuPosition.x}px`, top: `${menuPosition.y}px` }"
      @keydown="menuKeys"
    >
      <button
        v-for="(label, action) in menuActions"
        :key="action"
        type="button"
        role="menuitem"
        :disabled="action !== 2 && menuIndex === null"
        :class="{ 'legacy-context-menu__delete': action === 3 }"
        @click="menuAction(action)"
      >
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
        ><path :d="menuIcons[action]" /></svg>
        <span>{{ label }}</span>
      </button>
    </div>
    <dialog
      ref="dialog"
      class="legacy-command-dialog"
      :aria-label="locale === 'zh-CN' ? '事件指令' : 'Event command'"
      @cancel.prevent="closeDialog"
    >
      <header class="legacy-command-dialog__header">
        <strong>{{ insertionIndex !== null ? (locale === 'zh-CN' ? '插入指令' : 'Insert command') : (locale === 'zh-CN' ? '编辑指令' : 'Edit command') }}</strong>
        <button
          type="button"
          :aria-label="locale === 'zh-CN' ? '关闭' : 'Close'"
          @click="closeDialog"
        >
          ×
        </button>
      </header>
      <div class="legacy-command-dialog__body">
        <div
          class="legacy-command-picker"
        >
          <input
            v-model="search"
            type="search"
            :aria-label="locale === 'zh-CN' ? '搜索指令' : 'Search commands'"
            :placeholder="locale === 'zh-CN' ? '搜索指令…' : 'Search commands…'"
          >
          <button
            v-for="entry in pageCandidates"
            :key="entry.node.type"
            type="button"
            @click="chooseCommand(entry.node)"
          >
            {{ eventCommandDisplayLabel(entry.run[0].code, locale) }}
          </button>
          <p
            v-if="candidates.length === 0"
            class="legacy-command-picker__empty"
          >
            {{ locale === 'zh-CN' ? '没有匹配的指令' : 'No matching commands' }}
          </p>
        </div>
      </div>
      <nav
        class="legacy-command-pages"
        :aria-label="locale === 'zh-CN' ? '指令分页' : 'Command pages'"
      >
        <button
          type="button"
          :disabled="commandPage === 0"
          @click="commandPage--"
        >
          {{ locale === 'zh-CN' ? '上一页' : 'Previous' }}
        </button>
        <span aria-live="polite">{{ commandPage + 1 }} / {{ pageCount }}</span>
        <button
          type="button"
          :disabled="commandPage + 1 >= pageCount"
          @click="commandPage++"
        >
          {{ locale === 'zh-CN' ? '下一页' : 'Next' }}
        </button>
      </nav>
    </dialog>
    <dialog
      ref="parameterDialog"
      class="legacy-command-dialog"
      :aria-label="locale === 'zh-CN' ? '编辑指令参数' : 'Edit command parameters'"
      @cancel.prevent="closeParameters"
    >
      <header class="legacy-command-dialog__header">
        <strong>{{ locale === 'zh-CN' ? '编辑指令参数' : 'Edit command parameters' }}</strong>
        <button
          type="button"
          :aria-label="locale === 'zh-CN' ? '关闭' : 'Close'"
          @click="closeParameters"
        >
          ×
        </button>
      </header>
      <div class="legacy-command-dialog__body">
        <RmvaCommandEditor
          v-if="editing !== null"
          :commands="draftCommands ?? commands"
          :index="editing"
          :inserting="insertionIndex !== null"
          :definition="command => commandDefinition(command, locale)"
          @apply="applyCommands"
          @cancel="closeParameters"
        />
      </div>
    </dialog>
    <div
      v-if="projection.error !== null"
      class="rmva-legacy-event-view__state rmva-legacy-event-view__state--error"
      role="alert"
      data-testid="legacy-event-error"
    >
      <span class="rmva-legacy-event-view__state-title">{{ copy.errorTitle }}</span>
      <code class="rmva-legacy-event-view__state-detail">{{ projection.error }}</code>
    </div>

    <div
      v-else-if="projection.rows.length === 0"
      class="rmva-legacy-event-view__state"
      data-testid="legacy-event-empty"
      @contextmenu.prevent.stop="openMenu($event, null)"
    >
      {{ copy.empty }}
    </div>

    <ol
      v-else
      class="rmva-legacy-event-view__list"
      :aria-label="copy.listLabel(projection.rows.length)"
      data-testid="legacy-event-list"
    >
      <li
        v-for="row in projection.rows"
        :key="row.key"
        class="rmva-legacy-event-view__row"
        :class="`rmva-legacy-event-view__row--${row.kind}`"
        :style="{ paddingLeft: rowPadding(row.indent) }"
        :data-code="row.code"
        :data-indent="row.indent"
        tabindex="0"
        :aria-label="`${row.label}: ${row.detail}`"
        @dblclick="editCommand(row)"
        @contextmenu.prevent.stop="openMenu($event, Number(row.key.split(':')[0]))"
        @keydown.shift.f10.prevent="openMenu($event, Number(row.key.split(':')[0]))"
        @keydown.enter.prevent="editCommand(row)"
        @keydown.space.prevent="editCommand(row)"
      >
        <span
          class="rmva-legacy-event-view__marker"
          aria-hidden="true"
        >{{ markerFor(row) }}</span>
        <span
          v-if="showLabel(row)"
          class="rmva-legacy-event-view__label"
        >{{ row.label }}</span>
        <span
          v-if="row.detail.length > 0"
          class="rmva-legacy-event-view__detail"
        >{{ row.detail }}</span>
        <pre
          v-if="row.lines.length > 0"
          class="rmva-legacy-event-view__script"
          :aria-label="copy.scriptLabel"
        ><RmvaRubyCode :code="scriptText(row)" /></pre>
      </li>
    </ol>
    <button
      v-if="projection.error === null"
      type="button"
      class="legacy-add"
      @click="insertCommand(commands.length && commands[commands.length - 1].code === 0 ? commands.length - 1 : commands.length)"
    >
      {{ locale === 'zh-CN' ? '+ 添加指令' : '+ Add command' }}
    </button>
  </div>
</template>

<style scoped>
.legacy-command-dialog { width: min(760px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); padding: 0; border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); font: inherit; }
.legacy-command-dialog[open] { display: flex; flex-direction: column; }
.legacy-command-dialog::backdrop { background: rgba(1,4,9,.72); }
.legacy-command-dialog__header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; }
.legacy-command-dialog__body { min-height: 0; overflow: auto; }
.legacy-command-dialog__body :deep(.command-editor) { margin: 0; border: 0; }
.legacy-command-picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px,100%),1fr)); gap: 8px; padding: 16px; }
.legacy-command-picker input { grid-column: 1 / -1; }
.legacy-command-dialog button, .legacy-command-dialog input, .legacy-add { min-height: 28px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.legacy-command-picker button { text-align: left; font-size: 15px; min-height: 42px; padding: 8px 12px; }
.legacy-command-picker__empty { grid-column: 1 / -1; color: var(--medot-muted, #8b949e); }
.legacy-command-pages { display: flex; justify-content: center; align-items: center; gap: 16px; padding: 12px 16px; border-top: 1px solid var(--medot-border, #30363d); flex: none; font-size: 14px; }
.legacy-command-pages button:disabled { opacity: .45; cursor: default; }
.legacy-context-menu { position: fixed; inset: auto; margin: 0; padding: 4px; min-width: 160px; border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); font: inherit; }
.legacy-context-menu:popover-open { display: flex; flex-direction: column; }
.legacy-context-menu button { display: flex; align-items: center; gap: 10px; border: 0; background: transparent; color: inherit; text-align: left; font: inherit; padding: 8px 12px; min-height: 32px; cursor: pointer; }
.legacy-context-menu svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.legacy-context-menu button:hover { background: var(--medot-raised, #21262d); }
.legacy-context-menu button:disabled { color: var(--medot-muted, #8b949e); cursor: default; }
.legacy-context-menu .legacy-context-menu__delete { color: var(--medot-danger-text, #ff7b72); }
.legacy-add { flex: none; align-self: flex-start; margin: 12px; }
button:hover { background: var(--medot-raised, #21262d); }
button:focus-visible, input:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
.rmva-legacy-event-view {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  flex: 1;
  height: 100%;
  overflow: auto;
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
}

.rmva-legacy-event-view__state {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 16px;
  padding: 12px 14px;
  border: 1px dashed var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  color: var(--medot-muted, #8b949e);
  line-height: 1.5;
}

.rmva-legacy-event-view__state--error {
  border-style: solid;
  border-color: rgb(var(--medot-danger-rgb, 248 81 73) / 0.55);
  background: rgb(var(--medot-danger-rgb, 248 81 73) / 0.08);
  color: #ffa198;
}

.rmva-legacy-event-view__state-title {
  font-weight: 600;
}

.rmva-legacy-event-view__state-detail {
  display: block;
  padding: 6px 8px;
  border-radius: var(--ui-radius, 0px);
  background: rgba(1, 4, 9, 0.55);
  color: #ffdcd7;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
}

.rmva-legacy-event-view__list {
  margin: 0;
  padding: 4px 0;
  list-style: none;
}

.rmva-legacy-event-view__row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-height: 22px;
  padding-top: 2px;
  padding-right: 12px;
  padding-bottom: 2px;
  line-height: 1.5;
}

.rmva-legacy-event-view__row:hover {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.08);
}

.rmva-legacy-event-view__row--branch {
  background: rgb(var(--medot-warning-rgb, 210 153 34) / 0.05);
}

.rmva-legacy-event-view__row--branch:hover {
  background: rgb(var(--medot-warning-rgb, 210 153 34) / 0.12);
}

.rmva-legacy-event-view__row--continuation {
  color: var(--medot-muted, #8b949e);
}

.rmva-legacy-event-view__marker {
  flex: none;
  width: 12px;
  color: var(--medot-accent, #58a6ff);
  font-size: 11px;
  text-align: center;
  user-select: none;
}

.rmva-legacy-event-view__row--branch .rmva-legacy-event-view__marker {
  color: var(--medot-warning, #d29922);
}

.rmva-legacy-event-view__row--continuation .rmva-legacy-event-view__marker {
  color: var(--medot-subtle, #6e7681);
}

.rmva-legacy-event-view__label {
  flex: none;
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 600;
  white-space: nowrap;
}

.rmva-legacy-event-view__row--continuation .rmva-legacy-event-view__label {
  color: var(--medot-text, #c9d1d9);
  font-weight: 500;
}

.rmva-legacy-event-view__detail {
  min-width: 0;
  color: #b9dcff;
  background: #161f2a;
  padding: 3px 8px;
  border-radius: var(--ui-radius, 0px);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

.rmva-legacy-event-view__row { cursor: pointer; }
.rmva-legacy-event-view__row:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: -2px; }
.rmva-legacy-event-view__editor { flex: none; margin: 12px; padding: 12px; background: var(--medot-surface, #161b22); border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); display: flex; flex-direction: column; gap: 10px; }
.rmva-legacy-event-view__editor label { display: grid; grid-template-columns: 90px minmax(0, 1fr); align-items: start; gap: 8px; }
.rmva-legacy-event-view__editor input, .rmva-legacy-event-view__editor textarea, .rmva-legacy-event-view__editor select { width: 100%; box-sizing: border-box; padding: 7px; border: 1px solid var(--medot-border-strong, #484f58); background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
.rmva-legacy-event-view__editor-actions { display: flex; gap: 8px; }
.rmva-legacy-event-view__editor button { min-height: 28px; padding: 4px 12px; border: 1px solid var(--medot-border-strong, #484f58); background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); cursor: pointer; }
.rmva-legacy-event-view__editor :focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }

.rmva-legacy-event-view__row--branch .rmva-legacy-event-view__detail {
  color: #e3b341;
}

.rmva-legacy-event-view__script {
  flex-basis: 100%;
  margin: 2px 0 2px 18px;
  padding: 6px 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-recessed, #010409);
  color: var(--medot-text, #c9d1d9);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
