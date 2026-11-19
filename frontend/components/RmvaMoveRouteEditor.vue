<script setup lang="ts">
import { computed, ref } from 'vue';
import { i18n } from '@core/i18n';
import { MOVE_NAMES, moveFields } from '../database/commandEditing/moveFields';
import { options, type CommandField } from '../database/commandEditing/types';
import RmvaCommandField from './RmvaCommandField.vue';

const props = defineProps<{ modelValue: unknown }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void }>();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const locale = computed(() => chinese.value ? 'zh-CN' : 'en');
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
const route = computed(() => record(props.modelValue));
const ivars = computed(() => record(route.value.ivars));
const rawSteps = computed(() => {
  const list = ivars.value['@list'];
  if (Array.isArray(list)) return list;
  const items = record(list).items;
  return Array.isArray(items) ? items : [];
});
const terminal = computed(() => rawSteps.value.find(step => stepCode(step) === 0));
const steps = computed(() => rawSteps.value.filter(step => stepCode(step) !== 0));
const codeOptions = computed(() => options(locale.value, MOVE_NAMES).filter(option => option.value !== 0));
const flagDefinitions = [
  { key: '@repeat', en: 'Repeat', zh: '重复移动' },
  { key: '@skippable', en: 'Skip blocked', zh: '忽略无法移动' },
  { key: '@wait', en: 'Wait', zh: '等待完成' },
] as const;
const flags = computed(() => flagDefinitions.map(flag => ({ ...flag, label: chinese.value ? flag.zh : flag.en })));
const summary = computed(() => {
  const count = steps.value.length;
  const actions = chinese.value ? `${count} 个动作` : `${count} ${count === 1 ? 'action' : 'actions'}`;
  const active = flags.value.filter(flag => ivars.value[flag.key] === true).map(flag => flag.label);
  return active.length ? `${actions} · ${active.join(', ')}` : actions;
});
const dialog = ref<HTMLDialogElement | null>(null);
const draftSteps = ref<unknown[]>([]);
const draftFlags = ref<Record<string, unknown>>({});
const selected = ref(-1);
const selectedStep = computed(() => draftSteps.value[selected.value]);
const selectedCode = computed(() => stepCode(selectedStep.value));
const selectedParameters = computed(() => parameters(selectedStep.value));
const selectedFields = computed<readonly CommandField[]>(() => selectedStep.value ? moveFields({ command: { code: selectedCode.value, indent: 0, parameters: selectedParameters.value }, locale: locale.value }).fields : []);
function stepCode(step: unknown): number { return Number(record(record(step).ivars)['@code']); }
function parameters(step: unknown): unknown[] {
  const values = record(record(record(step).ivars)['@parameters']).items;
  return Array.isArray(values) ? values : [];
}
function codeLabel(code: number): string {
  return codeOptions.value.find(option => Number(option.value) === code)?.label ?? `#${code}`;
}
function open(): void {
  draftSteps.value = [...steps.value];
  draftFlags.value = { ...ivars.value };
  selected.value = draftSteps.value.length ? 0 : -1;
  dialog.value?.showModal();
}
function cancel(): void { dialog.value?.close(); }
function backdrop(event: MouseEvent): void { if (event.target === dialog.value) cancel(); }
function apply(): void {
  const flagsChanged = flagDefinitions.some(flag => (draftFlags.value[flag.key] === true) !== (ivars.value[flag.key] === true));
  if (!flagsChanged && JSON.stringify(draftSteps.value) === JSON.stringify(steps.value)) { dialog.value?.close(); return; }
  const list = ivars.value['@list'];
  const items = [...draftSteps.value, terminal.value ?? { __class: 'RPG::MoveCommand', ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }];
  const nextList = Array.isArray(list) ? items : { ...record(list), __class: 'Array', items };
  emit('update:modelValue', { ...route.value, __class: 'RPG::MoveRoute', ivars: { ...draftFlags.value, '@list': nextList } });
  dialog.value?.close();
}
function setFlag(key: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) draftFlags.value = { ...draftFlags.value, [key]: event.target.checked };
}
const defaults: Record<number, unknown[]> = { 14: [0, 0], 15: [60], 27: [1], 28: [1], 29: [4], 30: [3], 41: ['', 0], 42: [255], 43: [0], 44: [{ __class: 'RPG::SE', ivars: { '@name': '', '@volume': 80, '@pitch': 100 } }], 45: [''] };
function update(index: number, code: number, params: unknown[]): void {
  const next = [...draftSteps.value];
  const old = record(next[index]);
  next[index] = { ...old, __class: 'RPG::MoveCommand', ivars: { ...record(old.ivars), '@code': code, '@parameters': { ...record(record(old.ivars)['@parameters']), __class: 'Array', items: params } } };
  draftSteps.value = next;
}
function changeCode(event: Event): void {
  if (!(event.target instanceof HTMLSelectElement) || selected.value < 0) return;
  const code = Number(event.target.value);
  update(selected.value, code, defaults[code] ?? []);
}
function setParameter(parameter: number, value: unknown): void {
  if (selected.value < 0) return;
  const params = [...selectedParameters.value];
  params[parameter] = value;
  update(selected.value, selectedCode.value, params);
}
function add(): void {
  draftSteps.value = [...draftSteps.value, { __class: 'RPG::MoveCommand', ivars: { '@code': 1, '@parameters': { __class: 'Array', items: [] } } }];
  selected.value = draftSteps.value.length - 1;
}
function remove(index: number): void {
  draftSteps.value = draftSteps.value.filter((_, itemIndex) => itemIndex !== index);
  if (!draftSteps.value.length) selected.value = -1;
  else selected.value = Math.min(selected.value, draftSteps.value.length - 1);
}
function move(index: number, direction: number): void {
  const target = index + direction;
  if (target < 0 || target >= draftSteps.value.length) return;
  const next = [...draftSteps.value];
  [next[index], next[target]] = [next[target], next[index]];
  draftSteps.value = next;
  selected.value = target;
}
</script>

<template>
  <div class="route-editor">
    <button
      type="button"
      class="route-trigger"
      @click="open"
    >
      <span class="route-trigger__title">{{ chinese ? '移动路线' : 'Move route' }}</span>
      <span class="route-trigger__summary">{{ summary }}</span>
    </button>
    <dialog
      ref="dialog"
      class="route-dialog"
      :aria-label="chinese ? '编辑移动路线' : 'Edit move route'"
      @cancel.prevent="cancel"
      @click="backdrop"
    >
      <header class="route-dialog__header">
        <strong>{{ chinese ? '移动路线' : 'Move route' }}</strong>
        <button
          type="button"
          :aria-label="chinese ? '关闭' : 'Close'"
          @click="cancel"
        >
          ×
        </button>
      </header>
      <div class="route-dialog__body">
        <aside class="route-dialog__list">
          <div class="route-dialog__flags">
            <label
              v-for="flag in flags"
              :key="flag.key"
            >
              <input
                type="checkbox"
                :checked="draftFlags[flag.key] === true"
                @change="setFlag(flag.key, $event)"
              >
              {{ flag.label }}
            </label>
          </div>
          <ol class="route-dialog__steps">
            <li
              v-for="(step, index) in draftSteps"
              :key="index"
            >
              <button
                type="button"
                class="route-dialog__step"
                :class="{ 'route-dialog__step--selected': selected === index }"
                @click="selected = index"
              >
                <span class="route-dialog__index">{{ index + 1 }}</span>
                <span class="route-dialog__name">{{ codeLabel(stepCode(step)) }}</span>
              </button>
              <div class="route-dialog__step-actions">
                <button
                  type="button"
                  :disabled="index === 0"
                  :aria-label="chinese ? '上移' : 'Move up'"
                  @click="move(index, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  :disabled="index === draftSteps.length - 1"
                  :aria-label="chinese ? '下移' : 'Move down'"
                  @click="move(index, 1)"
                >
                  ↓
                </button>
                <button
                  type="button"
                  :aria-label="chinese ? '删除' : 'Remove'"
                  @click="remove(index)"
                >
                  ×
                </button>
              </div>
            </li>
          </ol>
          <p
            v-if="!draftSteps.length"
            class="route-dialog__empty"
          >
            {{ chinese ? '没有动作' : 'No actions' }}
          </p>
          <button
            type="button"
            class="route-dialog__add"
            @click="add"
          >
            {{ chinese ? '添加动作' : 'Add action' }}
          </button>
        </aside>
        <section class="route-dialog__detail">
          <template v-if="selectedStep">
            <label class="route-dialog__action">
              <span>{{ chinese ? '动作' : 'Action' }}</span>
              <select
                :value="selectedCode"
                :aria-label="chinese ? '移动动作' : 'Move action'"
                @change="changeCode"
              >
                <option
                  v-for="option in codeOptions"
                  :key="String(option.value)"
                  :value="Number(option.value)"
                >
                  {{ option.label }}
                </option>
              </select>
            </label>
            <RmvaCommandField
              v-for="field in selectedFields"
              :key="`${selected}-${field.index}`"
              :field="field"
              :parameters="selectedParameters"
              :model-value="selectedParameters[field.index]"
              @update:model-value="setParameter(field.index, $event)"
              @update:parameter="setParameter"
            />
            <p
              v-if="!selectedFields.length"
              class="route-dialog__hint"
            >
              {{ chinese ? '此动作没有参数' : 'This action has no parameters' }}
            </p>
          </template>
          <p
            v-else
            class="route-dialog__hint"
          >
            {{ chinese ? '请选择一个动作' : 'Select an action' }}
          </p>
        </section>
      </div>
      <footer class="route-dialog__footer">
        <button
          type="button"
          @click="cancel"
        >
          {{ chinese ? '取消' : 'Cancel' }}
        </button>
        <button
          type="button"
          class="route-dialog__apply"
          @click="apply"
        >
          {{ chinese ? '确定' : 'Apply' }}
        </button>
      </footer>
    </dialog>
  </div>
</template>

<style scoped>
.route-editor { display: flex; flex-direction: column; gap: 8px; }
.route-trigger { display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; padding: 8px 12px; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); font: inherit; text-align: left; cursor: pointer; }
.route-trigger:hover, .route-trigger:focus-visible { border-color: var(--medot-accent, #58a6ff); }
.route-trigger__title { font-weight: 600; }
.route-trigger__summary { overflow: hidden; color: var(--medot-muted, #8b949e); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.route-dialog { width: min(1100px, calc(100vw - 32px)); height: min(760px, calc(100dvh - 32px)); padding: 0; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); }
.route-dialog[open] { display: flex; flex-direction: column; }
.route-dialog::backdrop { background: rgba(0,0,0,.7); }
.route-dialog__header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; }
.route-dialog__header button { min-width: 30px; min-height: 30px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.route-dialog__body { display: grid; grid-template-columns: minmax(260px, 340px) minmax(0, 1fr); flex: 1; min-height: 0; }
.route-dialog__list { display: flex; flex-direction: column; gap: 10px; min-height: 0; padding: 12px; border-right: 1px solid var(--medot-border, #30363d); overflow: auto; }
.route-dialog__flags { display: flex; flex-direction: column; gap: 6px; padding-bottom: 10px; border-bottom: 1px solid var(--medot-border, #30363d); }
.route-dialog__flags label { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.route-dialog__steps { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.route-dialog__steps li { display: flex; align-items: stretch; gap: 4px; }
.route-dialog__step { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid transparent; border-radius: var(--ui-radius, 0px); font: inherit; text-align: left; cursor: pointer; }
.route-dialog__step:hover, .route-dialog__step--selected { border-color: var(--medot-accent, #58a6ff); background: rgb(var(--medot-accent-rgb, 88 166 255) / .12); }
.route-dialog__index { min-width: 1.5em; color: var(--medot-muted, #8b949e); font-size: 12px; }
.route-dialog__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.route-dialog__step-actions { display: flex; gap: 2px; }
.route-dialog__step-actions button { min-width: 28px; min-height: 28px; padding: 2px 4px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.route-dialog__step-actions button:disabled { opacity: .4; cursor: default; }
.route-dialog__empty, .route-dialog__hint { margin: 0; color: var(--medot-muted, #8b949e); font-size: 13px; font-style: italic; }
.route-dialog__add { align-self: flex-start; min-height: 30px; padding: 5px 10px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.route-dialog__detail { display: flex; flex-direction: column; gap: 12px; min-height: 0; padding: 16px; overflow: auto; }
.route-dialog__action { display: grid; grid-template-columns: minmax(100px, 160px) minmax(0, 1fr); align-items: center; gap: 10px; }
.route-dialog__action select { width: 100%; box-sizing: border-box; min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; }
.route-dialog__footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--medot-border, #30363d); flex: none; }
.route-dialog__footer button { min-height: 30px; padding: 6px 14px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.route-dialog__apply { background: var(--medot-success-solid, #238636); border-color: var(--medot-success-hover, #2ea043); }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
@media (max-width: 760px) {
  .route-dialog { width: calc(100vw - 16px); height: calc(100dvh - 16px); }
  .route-dialog__body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(180px, 40%) minmax(0, 1fr); }
  .route-dialog__list { border-right: none; border-bottom: 1px solid var(--medot-border, #30363d); }
}
</style>
