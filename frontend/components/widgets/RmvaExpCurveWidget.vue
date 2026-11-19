<script setup lang="ts">
import { computed, ref } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import {
  buildExpTable,
  expParamsToArray,
  normalizeExpParams,
  type ExpParams,
  type ExpLevelRow
} from '../../database/expCurve';

/**
 * Editor for a class's `exp_params` (the 4-number EXP curve params: basis,
 * extra, accelerationA, accelerationB). Shows the four values inline with an
 * "Edit Curve" button that opens a modal where you adjust the params and see a
 * live preview of the cumulative + per-level EXP for levels 1-99, plotted and
 * tabulated. Emits the immutable [basis, extra, accA, accB] array on change.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

type ParamKey = keyof ExpParams;

interface ParamField {
  key: ParamKey;
  label: string;
  min: number;
  max: number;
}

const PARAM_FIELDS: readonly ParamField[] = [
  { key: 'basis', label: 'expCurveBasis', min: 1, max: 999999 },
  { key: 'extra', label: 'expCurveExtra', min: 0, max: 999999 },
  { key: 'accelerationA', label: 'expCurveAccA', min: 10, max: 50 },
  { key: 'accelerationB', label: 'expCurveAccB', min: 10, max: 50 }
];

const params = computed<ExpParams>(() => normalizeExpParams(props.modelValue));

const open = ref(false);
const backdrop = ref<HTMLElement | null>(null);

const table = computed<ExpLevelRow[]>(() => buildExpTable(params.value));
const maxTotal = computed<number>(() => {
  const last = table.value[table.value.length - 1];
  return last && last.totalExp > 0 ? last.totalExp : 1;
});

// A compact SVG polyline of the cumulative curve (level on X, total EXP on Y).
const GRAPH_W = 520;
const GRAPH_H = 160;
const curvePoints = computed<string>(() => {
  const rows = table.value;
  if (rows.length === 0) return '';
  const maxLevel = rows[rows.length - 1].level;
  return rows
    .map((row) => {
      const x = ((row.level - 1) / Math.max(1, maxLevel - 1)) * GRAPH_W;
      const y = GRAPH_H - (row.totalExp / maxTotal.value) * GRAPH_H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
});

const openModal = (): void => {
  open.value = true;
};

const closeModal = (): void => {
  open.value = false;
};

const updateParam = (key: ParamKey, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const value = Number(target.value);
  if (!Number.isFinite(value)) return;
  const next: ExpParams = { ...params.value, [key]: value };
  emit('update:modelValue', expParamsToArray(next));
};

const formatExp = (value: number): string => value.toLocaleString('en-US');
</script>

<template>
  <div
    class="rmva-exp-curve"
    :data-field="field.name"
  >
    <figure
      class="rmva-exp-curve__graph"
      data-growth-preview
    >
      <svg
        :viewBox="`0 0 ${GRAPH_W} ${GRAPH_H}`"
        class="rmva-exp-curve__svg"
        role="img"
        :aria-label="$t('schemaWidgets.animation.expCurveTitle')"
      >
        <polyline
          :points="curvePoints"
          fill="none"
          stroke="#58a6ff"
          stroke-width="2"
        />
      </svg>
      <figcaption>{{ $t('schemaWidgets.animation.expCurveTitle') }} · Lv1–99</figcaption>
    </figure>
    <div class="rmva-exp-curve__summary">
      <span
        v-for="pf in PARAM_FIELDS"
        :key="pf.key"
        class="rmva-exp-curve__chip"
      >
        {{ $t(`schemaWidgets.animation.${pf.label}`) }}: {{ params[pf.key] }}
      </span>
      <button
        type="button"
        class="rmva-exp-curve__edit"
        data-exp-curve-open
        @click="openModal"
      >
        {{ $t('schemaWidgets.animation.expCurveEdit') }}
      </button>
    </div>

    <div
      v-if="open"
      ref="backdrop"
      class="rmva-exp-curve__modal"
      tabindex="-1"
      role="dialog"
      :aria-label="$t('schemaWidgets.animation.expCurveTitle')"
      @click.self="closeModal"
      @keydown.esc.stop.prevent="closeModal"
    >
      <div class="rmva-exp-curve__box">
        <header class="rmva-exp-curve__header">
          <h2 class="rmva-exp-curve__heading">
            {{ $t('schemaWidgets.animation.expCurveTitle') }}
          </h2>
          <button
            type="button"
            class="rmva-exp-curve__close"
            :aria-label="$t('common.close')"
            data-exp-curve-close
            @click="closeModal"
          >
            ×
          </button>
        </header>

        <div class="rmva-exp-curve__params">
          <label
            v-for="pf in PARAM_FIELDS"
            :key="pf.key"
            class="rmva-exp-curve__field"
          >
            <span>{{ $t(`schemaWidgets.animation.${pf.label}`) }}</span>
            <input
              class="schema-widget__control"
              type="number"
              :data-exp-param="pf.key"
              :min="pf.min"
              :max="pf.max"
              step="1"
              :value="params[pf.key]"
              @input="updateParam(pf.key, $event)"
            >
          </label>
        </div>

        <figure class="rmva-exp-curve__graph">
          <svg
            :viewBox="`0 0 ${GRAPH_W} ${GRAPH_H}`"
            preserveAspectRatio="none"
            class="rmva-exp-curve__svg"
            role="img"
            :aria-label="$t('schemaWidgets.animation.expCurveGraph')"
          >
            <polyline
              :points="curvePoints"
              fill="none"
              stroke="#58a6ff"
              stroke-width="2"
            />
          </svg>
          <figcaption class="rmva-exp-curve__graph-caption">
            {{ $t('schemaWidgets.animation.expCurveMaxTotal', { exp: formatExp(maxTotal) }) }}
          </figcaption>
        </figure>

        <div class="rmva-exp-curve__table-wrap">
          <table
            class="rmva-exp-curve__table"
            data-exp-curve-table
          >
            <thead>
              <tr>
                <th>{{ $t('schemaWidgets.animation.expCurveLevel') }}</th>
                <th>{{ $t('schemaWidgets.animation.expCurveTotal') }}</th>
                <th>{{ $t('schemaWidgets.animation.expCurveToNext') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in table"
                :key="row.level"
                :data-exp-level="row.level"
              >
                <td>{{ row.level }}</td>
                <td>{{ formatExp(row.totalExp) }}</td>
                <td>{{ row.level === 1 ? '—' : formatExp(row.toNext) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rmva-exp-curve {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-exp-curve__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rmva-exp-curve__chip {
  display: inline-flex;
  align-items: center;
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
}

.rmva-exp-curve__edit {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-accent, #58a6ff);
  padding: 6px 12px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.rmva-exp-curve__edit:hover,
.rmva-exp-curve__edit:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-hover-alt, #2d333b);
  outline: none;
}

.rmva-exp-curve__modal {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.82);
  backdrop-filter: blur(4px);
  padding: 24px;
}

.rmva-exp-curve__box {
  display: flex;
  flex-direction: column;
  width: min(600px, 92vw);
  max-height: 88vh;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  box-shadow: none;
  padding: 16px;
  gap: 14px;
}

.rmva-exp-curve__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rmva-exp-curve__heading {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.rmva-exp-curve__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  outline: none;
}

.rmva-exp-curve__close:hover,
.rmva-exp-curve__close:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-exp-curve__params {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rmva-exp-curve__field {
  display: grid;
  gap: 5px;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.schema-widget__control {
  width: 100%;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.schema-widget__control:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-exp-curve__graph {
  margin: 0;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 10px;
}

.rmva-exp-curve__svg {
  display: block;
  width: 100%;
  height: 120px;
}

.rmva-exp-curve__graph-caption {
  margin-top: 6px;
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
}

.rmva-exp-curve__table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
}

.rmva-exp-curve__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.rmva-exp-curve__table th,
.rmva-exp-curve__table td {
  padding: 6px 12px;
  text-align: right;
  border-bottom: 1px solid var(--medot-raised, #21262d);
}

.rmva-exp-curve__table th:first-child,
.rmva-exp-curve__table td:first-child {
  text-align: left;
}

.rmva-exp-curve__table thead th {
  position: sticky;
  top: 0;
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
  font-weight: 700;
}

.rmva-exp-curve__table tbody tr:hover {
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.08);
}
</style>
