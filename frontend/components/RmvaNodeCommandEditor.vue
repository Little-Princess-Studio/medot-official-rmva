<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { i18n } from '@core/i18n';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import type { MedotEditor } from '@core/plugins/types/sdk';
import type { RmvaEventCommand } from '../eventCommands';
import { commandListToFlow, flowToCommandProjection } from '../database/eventConvert';
import { describeEventCommands } from '../database/eventCommandDisplay';
import { commandDefinition } from '../database/commandEditing/definition';
import RmvaCommandEditor from './RmvaCommandEditor.vue';
import RmvaRubyCode from './RmvaRubyCode.vue';

const props = defineProps<{ editor: MedotEditor; nodeId: string; revision: number }>();
const locale = computed(() => i18n.global.locale.value === 'zh-CN' ? 'zh-CN' : 'en');
const dialog = ref<HTMLDialogElement | null>(null);
const database = useDatabaseStore();
const project = useProjectStore();
const draft = ref<{ commands: RmvaEventCommand[]; index: number } | null>(null);
const expandedText = ref(false);
const textValue = computed(() => {
  const value = projection.value;
  if (!value || index.value === undefined || value.commands[index.value]?.code !== 101) return null;
  const lines: string[] = [];
  for (let i = index.value + 1; value.commands[i]?.code === 401 && value.commands[i].indent === value.commands[index.value].indent; i++) lines.push(String(value.commands[i].parameters[0] ?? ''));
  return lines.join('\n');
});
function updateText(event: Event): void {
  if (!(event.target instanceof HTMLTextAreaElement) || !projection.value || index.value === undefined) return;
  const text = event.target.value;
  props.editor.node.updateParam('text', text);
  props.editor.node.updateParam('__rmvaDirty', true);
}
const projection = computed(() => {
  void props.revision;
  const flow = props.editor.node.getFlow?.();
  if (!flow) return null;
  const live = flowToCommandProjection(flow);
  if (live.nodeCommandIndices.has(props.nodeId)) return live;
  const node = flow.nodes.find(node => node.id === props.nodeId);
  if (!node) return live;
  return flowToCommandProjection({
    nodes: [{ id: 'node-edit-start', type: 'start', position: { x: 0, y: 0 }, data: { type: 'start', params: {} } }, ...flow.nodes.filter(node => node.type !== 'start')],
    edges: [{ id: 'node-edit-entry', source: 'node-edit-start', sourceHandle: 'out', target: node.id, targetHandle: 'in' }, ...flow.edges.filter(edge => edge.source !== props.nodeId || edge.sourceHandle !== 'out')]
  });
});
const index = computed(() => projection.value?.nodeCommandIndices.get(props.nodeId));
const row = computed(() => {
  const value = projection.value;
  return value && index.value !== undefined
    ? describeEventCommands(value.commands, locale.value).find(row => Number(row.key.split(':')[0]) === index.value)
    : undefined;
});
const references = computed(() => {
  const command = index.value === undefined ? undefined : projection.value?.commands[index.value];
  if (!command) return [];
  return commandDefinition(command, locale.value).fields.flatMap(field => {
    if (field.kind !== 'reference') return [];
    const value = command.parameters[field.index];
    const special = field.specials?.find(option => option.value === value);
    if (special) return [{ label: field.label, value: special.label }];
    let name: unknown;
    if (field.source === 'switches' || field.source === 'variables') {
      const names = database.getRow('system', '1')?.[field.source];
      if (Array.isArray(names)) name = names[Number(value) - 1];
    } else if (field.source === 'maps') name = project.project.maps[String(value)]?.name;
    else name = database.getRow(field.source, String(value))?.name;
    return name ? [{ label: field.label, value: `${String(name)} [${String(value)}]` }] : [];
  });
});
async function edit(): Promise<void> {
  if (!projection.value || index.value === undefined) return;
  draft.value = { commands: projection.value.commands, index: index.value };
  await nextTick();
  dialog.value?.showModal();
}
function close(): void { dialog.value?.close(); draft.value = null; }
function apply(commands: RmvaEventCommand[]): void {
  const previous = props.editor.node.getFlow?.();
  if (!previous) return;
  const next = commandListToFlow(commands);
  const live = flowToCommandProjection(previous);
  if (!live.nodeCommandIndices.has(props.nodeId)) {
    const replacement = next.nodes.find(node => node.type !== 'start');
    const original = previous.nodes.find(node => node.id === props.nodeId);
    if (replacement?.data && original) {
      props.editor.node.replaceFlow?.({ ...previous, nodes: previous.nodes.map(node => node === original ? { ...node, data: replacement.data } : node) });
      close();
    }
    return;
  }
  const positions = new Map(previous.nodes.map(node => [node.id, node.position]));
  for (const node of next.nodes) node.position = positions.get(node.id) ?? node.position;
  close();
  props.editor.node.replaceFlow?.(next);
}
</script>

<template>
  <div
    class="rmva-node-command"
    @dblclick.stop="edit"
  >
    <div class="rmva-node-command__summary">
      {{ row?.detail }}
    </div>
    <template v-if="textValue !== null">
      <textarea
        class="nodrag nopan rmva-node-command__text"
        :value="textValue"
        :rows="expandedText ? Math.max(4, textValue.split('\n').length) : 3"
        :aria-label="locale === 'zh-CN' ? '文字内容' : 'Text content'"
        @change="updateText"
        @dblclick.stop
      />
      <button
        class="nodrag nopan"
        type="button"
        :aria-expanded="expandedText"
        @click.stop="expandedText = !expandedText"
      >
        {{ expandedText ? (locale === 'zh-CN' ? '显示部分' : 'Show less') : (locale === 'zh-CN' ? '显示全部' : 'Show all') }}
      </button>
    </template>
    <div
      v-for="reference in references"
      :key="reference.label"
      class="rmva-node-command__summary"
    >
      {{ reference.label }}: {{ reference.value }}
    </div>
    <pre v-if="row?.lines.length"><RmvaRubyCode :code="row.lines.join('\n')" /></pre>
    <button
      class="nodrag nopan"
      type="button"
      :disabled="index === undefined"
      @click.stop="edit"
    >
      {{ locale === 'zh-CN' ? '编辑参数' : 'Edit parameters' }}
    </button>
    <Teleport to="body">
      <dialog
        ref="dialog"
        class="rmva-node-command__dialog"
        :aria-label="locale === 'zh-CN' ? '编辑指令参数' : 'Edit command parameters'"
        @cancel.prevent="close"
      >
        <header>
          <strong>{{ locale === 'zh-CN' ? '编辑指令参数' : 'Edit command parameters' }}</strong>
          <button
            type="button"
            :aria-label="locale === 'zh-CN' ? '关闭' : 'Close'"
            @click="close"
          >
            ×
          </button>
        </header>
        <RmvaCommandEditor
          v-if="draft"
          :commands="draft.commands"
          :index="draft.index"
          :definition="command => commandDefinition(command, locale)"
          @apply="apply"
          @cancel="close"
        />
      </dialog>
    </Teleport>
  </div>
</template>

<style scoped>
.rmva-node-command { min-width: 180px; max-width: 260px; font-size: 12px; color: var(--text-primary, var(--medot-text, #c9d1d9)); }
.rmva-node-command__summary { white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: 8px; }
.rmva-node-command pre { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 120px; overflow: auto; }
.rmva-node-command__text { box-sizing: border-box; width: 100%; resize: vertical; background: var(--bg-primary, var(--medot-canvas, #0d1117)); border: 1px solid var(--border-color, var(--medot-border, #30363d)); border-radius: var(--ui-radius, 0px); color: inherit; padding: 6px; font: inherit; margin-bottom: 6px; }
button { min-height: 26px; padding: 3px 8px; border: 1px solid var(--border-color, var(--medot-border, #30363d)); border-radius: var(--ui-radius, 0px); background: var(--bg-tertiary, var(--medot-raised, #21262d)); color: inherit; cursor: pointer; }
button:hover { background: var(--bg-hover, var(--medot-border, #30363d)); }
button:focus-visible { outline: 2px solid var(--accent-color, var(--medot-accent, #58a6ff)); outline-offset: 2px; }
button:disabled { opacity: .5; cursor: default; }
.rmva-node-command__dialog { width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 16px; border: 1px solid var(--border-color, var(--medot-border, #30363d)); border-radius: var(--ui-radius, 0px); background: var(--bg-secondary, var(--medot-surface, #161b22)); color: var(--text-primary, var(--medot-text, #c9d1d9)); overflow: auto; }
.rmva-node-command__dialog::backdrop { background: #0009; }
header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
</style>
