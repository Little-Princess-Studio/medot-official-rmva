<script setup lang="ts">
import { computed, ref } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { PARAM_LABEL } from '../../database/rmvaCodes';
import {
  applyGeneratedCurve,
  buildStatRows,
  generateCurve,
  readStatTable,
  setStatValue,
  statValue,
  STAT_MAX_LEVEL,
  type StatLevelRow,
  type StatTable
} from '../../database/statCurve';

/**
 * Visual editor for a class's `params` stat-growth Table (8 params x 100 levels,
 * RGSS `Table(8,100)`). Shows a compact summary inline with an "Edit Curves"
 * button opening a modal: pick one of the 8 stats, see its 1-99 growth plotted,
 * bulk-generate the curve from a base/max value + inflation knob (RPG Maker's
 * "Generate Curve"), or fine-tune any single level. Emits the immutable Table.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

const table = computed<StatTable>(() => readStatTable(props.modelValue));

const open = ref(false);
const backdrop = ref<HTMLElement | null>(null);
const selectedParam = ref(0);

// Generate sub-form state (defaults seeded from the selected stat's current curve).
const genBase = ref(1);
const genMax = ref(100);
const genInflation = ref(0);

const rows = computed<StatLevelRow[]>(() => buildStatRows(table.value, selectedParam.value));
const maxValue = computed<number>(() => {
  const peak = rows.value.reduce((acc, row) => Math.max(acc, row.value), 0);
  return peak > 0 ? peak : 1;
});

const GRAPH_W = 520;
const GRAPH_H = 160;
const curvePoints = computed<string>(() => {
  const list = rows.value;
  if (list.length === 0) return '';
  const maxLevel = list[list.length - 1].level;
  return list
    .map((row) => {
      const x = ((row.level - 1) / Math.max(1, maxLevel - 1)) * GRAPH_W;
      const y = GRAPH_H - (row.value / maxValue.value) * GRAPH_H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
});

const selectParam = (paramId: number): void => {
  selectedParam.value = paramId;
  // Seed the generate form from the current curve's endpoints.
  genBase.value = statValue(table.value, paramId, 1);
  genMax.value = statValue(table.value, paramId, STAT_MAX_LEVEL);
  genInflation.value = 0;
};

const openModal = (): void => {
  open.value = true;
  selectParam(selectedParam.value);
};

const closeModal = (): void => {
  open.value = false;
};

const numberFromEvent = (event: Event): number | undefined => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return undefined;
  const value = Number(target.value);
  return Number.isFinite(value) ? value : undefined;
};

const updateLevel = (level: number, event: Event): void => {
  const value = numberFromEvent(event);
  if (value === undefined) return;
  emit('update:modelValue', setStatValue(table.value, selectedParam.value, level, value));
};

const applyGenerate = (): void => {
  const curve = generateCurve(genBase.value, genMax.value, genInflation.value, STAT_MAX_LEVEL);
  emit('update:modelValue', applyGeneratedCurve(table.value, selectedParam.value, curve));
};

const updateGenBase = (event: Event): void => { const v = numberFromEvent(event); if (v !== undefined) genBase.value = v; };
const updateGenMax = (event: Event): void => { const v = numberFromEvent(event); if (v !== undefined) genMax.value = v; };
const updateGenInflation = (event: Event): void => { const v = numberFromEvent(event); if (v !== undefined) genInflation.value = v; };

const statLabel = (paramId: number): string => PARAM_LABEL[paramId] ?? `#${paramId}`;
const summary = computed<string>(() =>
  PARAM_LABEL.map((label, paramId) => `${label} ${statValue(table.value, paramId, 1)}→${statValue(table.value, paramId, STAT_MAX_LEVEL)}`).join('  ·  ')
);
</script>

<template>
  <div
    class="rmva-stat-curve"
    :data-field="field.name"
  >
    <nav
      class="rmva-stat-curve__tabs"
      :aria-label="$t('schemaWidgets.animation.statCurveTitle')"
    >
      <button
        v-for="(label, paramId) in PARAM_LABEL"
        :key="paramId"
        type="button"
        :aria-pressed="selectedParam === paramId"
        @click="selectParam(paramId)"
      >
        {{ label }}
      </button>
    </nav>
    <figure
      class="rmva-stat-curve__graph"
      data-growth-preview
    >
      <svg
        :viewBox="`0 0 ${GRAPH_W} ${GRAPH_H}`"
        class="rmva-stat-curve__svg"
        role="img"
        :aria-label="$t('schemaWidgets.animation.statCurveGraph')"
      >
        <polyline
          :points="curvePoints"
          fill="none"
          stroke="#58a6ff"
          stroke-width="2"
        />
      </svg>
      <figcaption>{{ statLabel(selectedParam) }} · Lv1 {{ statValue(table, selectedParam, 1) }} → Lv99 {{ statValue(table, selectedParam, STAT_MAX_LEVEL) }}</figcaption>
    </figure>
    <div class="rmva-stat-curve__summary">
      <span class="rmva-stat-curve__summary-text">{{ summary }}</span>
      <button
        type="button"
        class="rmva-stat-curve__edit"
        data-stat-curve-open
        @click="openModal"
      >
        {{ $t('schemaWidgets.animation.statCurveEdit') }}
      </button>
    </div>

    <div
      v-if="open"
      ref="backdrop"
      class="rmva-stat-curve__modal"
      tabindex="-1"
      role="dialog"
      :aria-label="$t('schemaWidgets.animation.statCurveTitle')"
      @click.self="closeModal"
      @keydown.esc.stop.prevent="closeModal"
    >
      <div class="rmva-stat-curve__box">
        <header class="rmva-stat-curve__header">
          <h2 class="rmva-stat-curve__heading">
            {{ $t('schemaWidgets.animation.statCurveTitle') }}
          </h2>
          <button
            type="button"
            class="rmva-stat-curve__close"
            :aria-label="$t('common.close')"
            data-stat-curve-close
            @click="closeModal"
          >
            ×
          </button>
        </header>

        <nav
          class="rmva-stat-curve__tabs"
          role="tablist"
        >
          <button
            v-for="(label, paramId) in PARAM_LABEL"
            :key="paramId"
            type="button"
            class="rmva-stat-curve__tab"
            :class="{ active: selectedParam === paramId }"
            :data-stat-tab="paramId"
            :aria-selected="selectedParam === paramId"
            role="tab"
            @click="selectParam(paramId)"
          >
            {{ label }}
          </button>
        </nav>

        <figure class="rmva-stat-curve__graph">
          <svg
            :viewBox="`0 0 ${GRAPH_W} ${GRAPH_H}`"
            preserveAspectRatio="none"
            class="rmva-stat-curve__svg"
            role="img"
            :aria-label="$t('schemaWidgets.animation.statCurveGraph')"
          >
            <polyline
              :points="curvePoints"
              fill="none"
              stroke="#58a6ff"
              stroke-width="2"
            />
          </svg>
          <figcaption class="rmva-stat-curve__graph-caption">
            {{ statLabel(selectedParam) }} · {{ $t('schemaWidgets.animation.statCurvePeak', { value: maxValue }) }}
          </figcaption>
        </figure>

        <div class="rmva-stat-curve__generate">
          <label class="rmva-stat-curve__field">
            <span>{{ $t('schemaWidgets.animation.statCurveBase') }}</span>
            <input
              class="schema-widget__control"
              type="number"
              step="1"
              data-stat-gen="base"
              :value="genBase"
              @input="updateGenBase"
            >
          </label>
          <label class="rmva-stat-curve__field">
            <span>{{ $t('schemaWidgets.animation.statCurveMax') }}</span>
            <input
              class="schema-widget__control"
              type="number"
              step="1"
              data-stat-gen="max"
              :value="genMax"
              @input="updateGenMax"
            >
          </label>
          <label class="rmva-stat-curve__field">
            <span>{{ $t('schemaWidgets.animation.statCurveInflation') }} ({{ genInflation }})</span>
            <input
              class="rmva-stat-curve__slider"
              type="range"
              min="-100"
              max="100"
              step="1"
              data-stat-gen="inflation"
              :value="genInflation"
              @input="updateGenInflation"
            >
          </label>
          <button
            type="button"
            class="rmva-stat-curve__generate-btn"
            data-stat-generate
            @click="applyGenerate"
          >
            {{ $t('schemaWidgets.animation.statCurveGenerate') }}
          </button>
        </div>

        <div class="rmva-stat-curve__table-wrap">
          <table
            class="rmva-stat-curve__table"
            data-stat-curve-table
          >
            <thead>
              <tr>
                <th>{{ $t('schemaWidgets.animation.statCurveLevel') }}</th>
                <th>{{ statLabel(selectedParam) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in rows"
                :key="row.level"
                :data-stat-level="row.level"
              >
                <td>{{ row.level }}</td>
                <td>
                  <input
                    class="rmva-stat-curve__cell-input"
                    type="number"
                    step="1"
                    :data-stat-level-input="row.level"
                    :value="row.value"
                    @input="updateLevel(row.level, $event)"
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rmva-stat-curve {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-stat-curve__summary {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.rmva-stat-curve__summary-text {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
}

.rmva-stat-curve__edit {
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

.rmva-stat-curve__edit:hover,
.rmva-stat-curve__edit:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-hover-alt, #2d333b);
  outline: none;
}

.rmva-stat-curve__modal {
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

.rmva-stat-curve__box {
  display: flex;
  flex-direction: column;
  width: min(620px, 94vw);
  max-height: 90vh;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  box-shadow: none;
  padding: 16px;
  gap: 12px;
}

.rmva-stat-curve__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rmva-stat-curve__heading {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.rmva-stat-curve__close {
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

.rmva-stat-curve__close:hover,
.rmva-stat-curve__close:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-stat-curve__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.rmva-stat-curve__tab {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-muted, #8b949e);
  padding: 5px 10px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}

.rmva-stat-curve__tab:hover {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-text-strong, #e6edf3);
}

.rmva-stat-curve__tab.active {
  border-color: var(--medot-accent, #58a6ff);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.16);
  color: var(--medot-accent, #58a6ff);
}

.rmva-stat-curve__graph {
  margin: 0;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 10px;
}

.rmva-stat-curve__svg {
  display: block;
  width: 100%;
  height: 120px;
}

.rmva-stat-curve__graph-caption {
  margin-top: 6px;
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
}

.rmva-stat-curve__generate {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
  align-items: end;
  gap: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 10px;
}

.rmva-stat-curve__field {
  display: grid;
  gap: 5px;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.rmva-stat-curve__field--wide {
  grid-column: 1 / -1;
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

.rmva-stat-curve__slider {
  width: 100%;
  accent-color: var(--medot-accent, #58a6ff);
}

.rmva-stat-curve__generate-btn {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.14);
  color: var(--medot-accent, #58a6ff);
  padding: 8px 14px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.rmva-stat-curve__generate-btn:hover,
.rmva-stat-curve__generate-btn:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.24);
  outline: none;
}

.rmva-stat-curve__table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
}

.rmva-stat-curve__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.rmva-stat-curve__table th,
.rmva-stat-curve__table td {
  padding: 4px 12px;
  text-align: left;
  border-bottom: 1px solid var(--medot-raised, #21262d);
}

.rmva-stat-curve__table thead th {
  position: sticky;
  top: 0;
  background: var(--medot-raised, #21262d);
  color: var(--medot-muted, #8b949e);
  font-weight: 700;
}

.rmva-stat-curve__cell-input {
  width: 100%;
  max-width: 120px;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 4px 8px;
  font-size: 12px;
  outline: none;
}

.rmva-stat-curve__cell-input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}
</style>
