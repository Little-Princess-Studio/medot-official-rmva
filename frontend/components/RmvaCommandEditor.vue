<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { computed, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import type { RmvaEventCommand } from '../eventCommands';
import { eventCommandDisplayLabel } from '../database/eventCommandDisplay';
import { compoundFields } from '../database/commandEditing/moveFields';
import { replaceCommandRun } from '../database/commandEditing/sequenceEditing';
import { resolveCommandReferences } from '../database/commandEditing/graphReferences';
import type { CommandFieldDefinition } from '../database/commandEditing/types';
import RmvaCommandField from './RmvaCommandField.vue';
import RmvaMoveRouteEditor from './RmvaMoveRouteEditor.vue';
import RmvaShopEditor from './RmvaShopEditor.vue';
import RmvaCommandLocation from './RmvaCommandLocation.vue';
import RmvaBattlebackPreview from './RmvaBattlebackPreview.vue';

const props = defineProps<{ commands: readonly RmvaEventCommand[]; index: number; definition: (command: RmvaEventCommand) => CommandFieldDefinition; inserting?: boolean }>();
const emit = defineEmits<{ (event: 'apply', commands: RmvaEventCommand[]): void; (event: 'cancel'): void }>();
const locale = computed(() => i18n.global.locale.value === 'zh-CN' ? 'zh-CN' : 'en');
const command = computed(() => props.commands[props.index]);
const parameters = ref<unknown[]>([]);
const multiline = ref('');
const choices = ref<{ text: string; originalIndex: number | null }[]>([]);
const goods = ref<unknown[][]>([]);
const troopId = ref<number | undefined>(undefined);
const error = ref('');
let initialParameters: unknown[] = [];
let initialMultiline = '';
let initialChoices = '';
let initialGoods = '';
watch(() => [props.index, props.commands], () => {
  parameters.value = JSON.parse(JSON.stringify(command.value.parameters));
  parameters.value = parameters.value.map(value => resolveCommandReferences(value, props.commands));
  error.value = '';
  const continuation = command.value.code === 101 ? 401 : command.value.code === 105 ? 405 : command.value.code === 108 ? 408 : -1;
  const lines: string[] = command.value.code === 108 ? [String(command.value.parameters[0] ?? '')] : [];
  for (let i = props.index + 1; props.commands[i]?.code === continuation && props.commands[i]?.indent === command.value.indent; i++) lines.push(String(props.commands[i].parameters[0] ?? ''));
  multiline.value = lines.join('\n');
  const value = parameters.value[0];
  const array = value && typeof value === 'object' && 'items' in value ? value.items : value;
  choices.value = Array.isArray(array) ? array.map((text, originalIndex) => ({ text: String(text), originalIndex })) : [];
  goods.value = [parameters.value.slice(0, 4)];
  for (let i = props.index + 1; props.commands[i]?.code === 605 && props.commands[i]?.indent === command.value.indent; i++) goods.value.push(JSON.parse(JSON.stringify(props.commands[i].parameters)));
  initialParameters = JSON.parse(JSON.stringify(parameters.value));
  initialMultiline = multiline.value;
  initialChoices = JSON.stringify(choices.value);
  initialGoods = JSON.stringify(goods.value);
  let battle = props.index;
  while (battle >= 0 && props.commands[battle].code !== 301) battle--;
  troopId.value = battle >= 0 && props.commands[battle].parameters[0] === 0 ? Number(props.commands[battle].parameters[1]) : undefined;
}, { immediate: true });
const definition = computed(() => props.definition({ ...command.value, parameters: parameters.value }));
const labels = computed(() => props.commands.filter(command => command.code === 118).map(command => String(command.parameters[0])));
const location = computed(() => {
  switch (command.value.code) {
    case 201: return parameters.value[0] === 0 ? { mapId: Number(parameters.value[1]), x: 2, y: 3 } : null;
    case 202: return parameters.value[1] === 0 ? { mapId: Number(parameters.value[2]), x: 3, y: 4 } : null;
    case 203: return parameters.value[1] === 0 ? { mapId: undefined, x: 2, y: 3 } : null;
    case 285: return parameters.value[2] === 0 ? { mapId: undefined, x: 3, y: 4 } : null;
    default: return null;
  }
});
const fields = computed(() => {
  const list = [...(compoundFields({ command: { ...command.value, parameters: parameters.value }, locale: locale.value })?.fields ?? []), ...definition.value.fields];
  return list.filter((field, i) => list.findIndex(candidate => candidate.index === field.index) === i && !(command.value.code === 108 && field.index === 0));
});
function set(index: number, value: unknown): void {
  const next = [...parameters.value]; next[index] = value;
  parameters.value = definition.value.change ? definition.value.change(parameters.value, index, value) : next;
}
function apply(): void {
  try {
    for (const field of fields.value) {
      const value = parameters.value[field.index];
      if (field.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value) || (field.min !== undefined && value < field.min) || (field.max !== undefined && value > field.max) || (field.step !== 0.01 && !Number.isInteger(value)))) throw new Error(`${field.label}: ${localized('Invalid value', '数值无效')}`);
    }
    if (command.value.code === 102 && (choices.value.length < 1 || choices.value.length > 4 || choices.value.some(choice => !choice.text.trim()))) throw new Error(localized('Choices need 1–4 non-empty entries', '需要1至4个非空选项'));
    if (command.value.code === 102 && typeof parameters.value[1] === 'number' && parameters.value[1] > choices.value.length && parameters.value[1] !== 5) throw new Error(localized('Cancel target must be an existing choice', '取消目标必须是已有选项'));
    const parametersChanged = JSON.stringify(initialParameters) !== JSON.stringify(parameters.value);
    if (!props.inserting && !parametersChanged && initialMultiline === multiline.value && initialChoices === JSON.stringify(choices.value) && initialGoods === JSON.stringify(goods.value)) { emit('cancel'); return; }
    const next = parameters.value.map((value, index) => JSON.stringify(value) === JSON.stringify(initialParameters[index]) ? command.value.parameters[index] : value);
    emit('apply', replaceCommandRun(props.commands, props.index, next, [101,105,108].includes(command.value.code) && initialMultiline !== multiline.value ? multiline.value : undefined, command.value.code === 102 ? choices.value : undefined, command.value.code === 302 ? goods.value : undefined));
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
}
function moveChoice(index: number, direction: number): void { const next = [...choices.value]; const target = index + direction; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; choices.value = next; }
</script>

<template>
  <form
    class="command-editor"
    @submit.prevent="apply"
  >
    <strong>{{ eventCommandDisplayLabel(command.code, locale) }}</strong>
    <RmvaCommandField
      v-for="field in fields"
      :key="`${field.index}-${field.kind}`"
      :field="field"
      :ruby="[355, 655].includes(command.code) && field.index === 0"
      :model-value="parameters[field.index]"
      :parameters="parameters"
      :labels="labels"
      :troop-id="troopId"
      @update:model-value="set(field.index, $event)"
      @update:parameter="set"
    />
    <RmvaCommandLocation
      v-if="location"
      :map-id="location.mapId"
      :x="Number(parameters[location.x])"
      :y="Number(parameters[location.y])"
      @select="(x, y) => { if (location) { set(location.x, x); set(location.y, y); } }"
    />
    <RmvaBattlebackPreview
      v-if="command.code === 283"
      :first="parameters[0]"
      :second="parameters[1]"
    />
    <label v-if="[101,105,108].includes(command.code)">
      {{ locale === 'zh-CN' ? '完整内容' : 'Full text' }}
      <textarea
        v-model="multiline"
        rows="5"
      />
    </label>
    <div
      v-if="command.code === 102"
      class="command-editor__choices"
    >
      <div
        v-for="(choice, choiceIndex) in choices"
        :key="choiceIndex"
        class="command-editor__choice"
      >
        <input
          v-model="choice.text"
          :aria-label="`${localized('Choice', '选项')} ${choiceIndex + 1}`"
        >
        <button
          type="button"
          :disabled="choiceIndex === 0"
          @click="moveChoice(choiceIndex, -1)"
        >
          ↑
        </button>
        <button
          type="button"
          :disabled="choiceIndex === choices.length - 1"
          @click="moveChoice(choiceIndex, 1)"
        >
          ↓
        </button>
        <button
          type="button"
          :disabled="choices.length === 1"
          @click="choices.splice(choiceIndex, 1)"
        >
          {{ locale === 'zh-CN' ? '删除' : 'Remove' }}
        </button>
      </div>
      <button
        type="button"
        :disabled="choices.length >= 4"
        @click="choices.push({ text: '', originalIndex: null })"
      >
        {{ locale === 'zh-CN' ? '添加选项' : 'Add choice' }}
      </button>
    </div>
    <RmvaMoveRouteEditor
      v-if="command.code === 205"
      :model-value="parameters[1]"
      @update:model-value="set(1, $event)"
    />
    <RmvaShopEditor
      v-if="command.code === 302"
      v-model="goods"
    />
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
    <div class="command-editor__actions">
      <button type="submit">
        {{ locale === 'zh-CN' ? '应用' : 'Apply' }}
      </button>
      <button
        type="button"
        @click="emit('cancel')"
      >
        {{ locale === 'zh-CN' ? '取消' : 'Cancel' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.command-editor { display: flex; flex-direction: column; gap: 12px; padding: 16px; margin: 12px; border: 1px solid var(--medot-border, #30363d); background: var(--medot-surface, #161b22); border-radius: var(--ui-radius, 0px); flex: none; }
.command-editor__choice, .command-editor__actions { display: flex; gap: 8px; }
.command-editor__choices { display: flex; flex-direction: column; gap: 8px; }
input, textarea, button { min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; }
input, textarea { width: 100%; box-sizing: border-box; }
button:disabled { opacity: 0.4; }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
</style>
