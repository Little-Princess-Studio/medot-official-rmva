<script setup lang="ts">
import { computed, ref } from 'vue';
import { i18n } from '@core/i18n';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import RmvaCommandReference from './RmvaCommandReference.vue';
import RmvaGoodsIcon from './RmvaGoodsIcon.vue';

const props = defineProps<{ modelValue: readonly unknown[][] }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown[][]): void }>();
const database = useDatabaseStore();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const label = (en: string, zh: string): string => chinese.value ? zh : en;
const dialog = ref<HTMLDialogElement | null>(null);
const draft = ref<unknown[][]>([]);
const typeOptions = computed(() => [
  { value: 0, label: label('Item', '物品') },
  { value: 1, label: label('Weapon', '武器') },
  { value: 2, label: label('Armor', '防具') },
]);
const priceOptions = computed(() => [
  { value: 0, label: label('Database price', '数据库价格') },
  { value: 1, label: label('Custom price', '指定价格') },
]);
const table = (type: number): string => type === 1 ? 'weapons' : type === 2 ? 'armors' : 'items';
const row = (good: unknown): Record<string, unknown> => {
  const type = Number(Array.isArray(good) ? good[0] : 0);
  const id = Number(Array.isArray(good) ? good[1] : 0);
  return database.getRow(table(type), String(id)) ?? {};
};
const name = (good: unknown): string => {
  const value = row(good).name;
  return typeof value === 'string' && value ? value : label('Missing', '未找到');
};
const icon = (good: unknown): number => Number(row(good).iconIndex ?? 0);
const summary = computed(() => {
  const count = props.modelValue.length;
  const names = props.modelValue.slice(0, 3).map(name).join(', ');
  const more = count > 3 ? ` +${count - 3}` : '';
  return count ? `${count} ${label(count === 1 ? 'good' : 'goods', '件商品')} · ${names}${more}` : label('No goods', '没有商品');
});
function open(): void {
  draft.value = props.modelValue.map(good => [...good]);
  dialog.value?.showModal();
}
function cancel(): void { dialog.value?.close(); }
function backdrop(event: MouseEvent): void { if (event.target === dialog.value) cancel(); }
function apply(): void {
  if (JSON.stringify(draft.value) === JSON.stringify(props.modelValue)) { dialog.value?.close(); return; }
  emit('update:modelValue', draft.value.map(good => [...good]));
  dialog.value?.close();
}
function set(index: number, key: number, value: unknown): void {
  const goods = draft.value.map(good => [...good]);
  goods[index][key] = value;
  if (key === 0) goods[index][1] = 1;
  draft.value = goods;
}
function select(index: number, key: number, event: Event): void {
  if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) set(index, key, Number(event.target.value));
}
function add(): void {
  draft.value = [...draft.value.map(good => [...good]), [0, 1, 0, 0]];
}
function remove(index: number): void {
  draft.value = draft.value.filter((_, itemIndex) => itemIndex !== index).map(good => [...good]);
}
function move(index: number, direction: number): void {
  const target = index + direction;
  if (target < 0 || target >= draft.value.length) return;
  const goods = draft.value.map(good => [...good]);
  [goods[index], goods[target]] = [goods[target], goods[index]];
  draft.value = goods;
}
</script>

<template>
  <div class="shop-editor">
    <button
      type="button"
      class="shop-trigger"
      @click="open"
    >
      <span class="shop-trigger__title">{{ label('Shop goods', '商店商品') }}</span>
      <span class="shop-trigger__summary">{{ summary }}</span>
    </button>
    <dialog
      ref="dialog"
      class="shop-dialog"
      :aria-label="label('Edit shop goods', '编辑商店商品')"
      @cancel.prevent="cancel"
      @click="backdrop"
    >
      <header class="shop-dialog__header">
        <strong>{{ label('Shop goods', '商店商品') }}</strong>
        <button
          type="button"
          :aria-label="label('Close', '关闭')"
          @click="cancel"
        >
          ×
        </button>
      </header>
      <div class="shop-dialog__body">
        <table class="shop-dialog__table">
          <thead>
            <tr>
              <th scope="col">
                {{ label('Order', '顺序') }}
              </th>
              <th scope="col">
                {{ label('Type', '类型') }}
              </th>
              <th scope="col">
                {{ label('Goods', '商品') }}
              </th>
              <th scope="col">
                {{ label('Icon', '图标') }}
              </th>
              <th scope="col">
                {{ label('Price', '价格') }}
              </th>
              <th scope="col">
                {{ label('Remove', '删除') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(good, index) in draft"
              :key="index"
            >
              <td class="shop-dialog__order">
                <button
                  type="button"
                  :disabled="index === 0"
                  :aria-label="label('Move up', '上移')"
                  @click="move(index, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  :disabled="index === draft.length - 1"
                  :aria-label="label('Move down', '下移')"
                  @click="move(index, 1)"
                >
                  ↓
                </button>
              </td>
              <td>
                <select
                  :value="Number(good[0])"
                  :aria-label="label('Goods type', '商品类型')"
                  @change="select(index, 0, $event)"
                >
                  <option
                    v-for="option in typeOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
              </td>
              <td>
                <RmvaCommandReference
                  :source="table(Number(good[0]))"
                  :model-value="good[1]"
                  @update:model-value="set(index, 1, $event)"
                />
              </td>
              <td class="shop-dialog__icon">
                <RmvaGoodsIcon :index="icon(good)" />
              </td>
              <td class="shop-dialog__price">
                <select
                  :value="Number(good[2])"
                  :aria-label="label('Price type', '价格类型')"
                  @change="select(index, 2, $event)"
                >
                  <option
                    v-for="option in priceOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
                <input
                  v-if="Number(good[2]) === 1"
                  type="number"
                  min="0"
                  :value="Number(good[3])"
                  :aria-label="label('Price', '价格')"
                  @input="select(index, 3, $event)"
                >
              </td>
              <td>
                <button
                  type="button"
                  :disabled="draft.length === 1"
                  @click="remove(index)"
                >
                  {{ label('Remove', '删除') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p
          v-if="!draft.length"
          class="shop-dialog__empty"
        >
          {{ label('No goods', '没有商品') }}
        </p>
        <button
          type="button"
          class="shop-dialog__add"
          @click="add"
        >
          {{ label('Add goods', '添加商品') }}
        </button>
      </div>
      <footer class="shop-dialog__footer">
        <button
          type="button"
          @click="cancel"
        >
          {{ label('Cancel', '取消') }}
        </button>
        <button
          type="button"
          class="shop-dialog__apply"
          @click="apply"
        >
          {{ label('Apply', '确定') }}
        </button>
      </footer>
    </dialog>
  </div>
</template>

<style scoped>
.shop-editor { display: flex; flex-direction: column; gap: 8px; }
.shop-trigger { display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; padding: 8px 12px; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); font: inherit; text-align: left; cursor: pointer; }
.shop-trigger:hover, .shop-trigger:focus-visible { border-color: var(--medot-accent, #58a6ff); }
.shop-trigger__title { font-weight: 600; }
.shop-trigger__summary { overflow: hidden; color: var(--medot-muted, #8b949e); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.shop-dialog { width: min(1080px, calc(100vw - 32px)); max-height: min(760px, calc(100dvh - 32px)); padding: 0; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); }
.shop-dialog[open] { display: flex; flex-direction: column; }
.shop-dialog::backdrop { background: rgba(0,0,0,.7); }
.shop-dialog__header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; }
.shop-dialog__header button { min-width: 30px; min-height: 30px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.shop-dialog__body { display: flex; flex-direction: column; gap: 10px; min-height: 0; padding: 12px 16px; overflow: auto; }
.shop-dialog__table { width: 100%; min-width: 720px; border-collapse: collapse; }
.shop-dialog__table th { padding: 6px 8px; color: var(--medot-muted, #8b949e); font-size: 11px; font-weight: 600; text-align: left; text-transform: uppercase; border-bottom: 1px solid var(--medot-border, #30363d); }
.shop-dialog__table td { padding: 6px 8px; vertical-align: middle; border-bottom: 1px solid var(--medot-raised, #21262d); }
.shop-dialog__table select, .shop-dialog__table input { width: 100%; box-sizing: border-box; min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; }
.shop-dialog__table button { min-width: 28px; min-height: 28px; padding: 2px 6px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.shop-dialog__table button:disabled { opacity: .4; cursor: default; }
.shop-dialog__order { white-space: nowrap; }
.shop-dialog__icon { width: 48px; }
.shop-dialog__price { min-width: 180px; }
.shop-dialog__price select, .shop-dialog__price input { margin-bottom: 4px; }
.shop-dialog__empty { margin: 0; color: var(--medot-muted, #8b949e); font-size: 13px; font-style: italic; }
.shop-dialog__add { align-self: flex-start; min-height: 30px; padding: 5px 10px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.shop-dialog__footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--medot-border, #30363d); flex: none; }
.shop-dialog__footer button { min-height: 30px; padding: 6px 14px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
.shop-dialog__apply { background: var(--medot-success-solid, #238636); border-color: var(--medot-success-hover, #2ea043); }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
@media (max-width: 760px) {
  .shop-dialog { width: calc(100vw - 16px); max-height: calc(100dvh - 16px); }
}
</style>
