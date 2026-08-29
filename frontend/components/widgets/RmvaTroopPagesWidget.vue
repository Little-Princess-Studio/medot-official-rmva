<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '../../../../i18n';
import type { FieldSchema } from '../../../../schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const SPAN_LABEL: Readonly<Record<number, string>> = { 0: 'Battle', 1: 'Turn End', 2: 'Moment' };

interface TroopPageRow {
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

const rows = computed<TroopPageRow[]>(() => {
  return pages.value.flatMap((page, index) => {
    if (!isTroopPageValue(page)) return [];
    return [{
      index,
      pageNumber: index + 1,
      span: page.span,
      spanLabel: SPAN_LABEL[page.span] ?? `#${page.span}`,
      commandCount: Array.isArray(page.list) ? page.list.length : 0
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
    <div
      v-for="row in rows"
      :key="row.pageNumber"
      class="rmva-troop-pages-widget__row"
    >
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
.rmva-troop-pages-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: #e6edf3;
  font-size: 13px;
}

.rmva-troop-pages-widget__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #161b22;
  padding: 7px 10px;
}

.rmva-troop-pages-widget__title {
  color: #e6edf3;
  font-weight: 600;
}

.rmva-troop-pages-widget__span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.rmva-troop-pages-widget__label {
  color: #8b949e;
  font-size: 12px;
  font-weight: 600;
}

.rmva-troop-pages-widget__select {
  box-sizing: border-box;
  min-width: 118px;
  background: #0d1117;
  border: 1px solid #30363d;
  color: #e6edf3;
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 13px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-troop-pages-widget__select:focus {
  border-color: #58a6ff;
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.18);
}

.rmva-troop-pages-widget__meta {
  color: #8b949e;
}

.rmva-troop-pages-widget__chip {
  border-radius: 999px;
  background: rgba(88, 166, 255, 0.12);
  color: #58a6ff;
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 600;
}

.rmva-troop-pages-widget__empty {
  margin: 0;
  color: #8b949e;
  font-size: 13px;
  font-style: italic;
}
</style>
