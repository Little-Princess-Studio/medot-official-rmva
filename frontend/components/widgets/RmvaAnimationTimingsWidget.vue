<script setup lang="ts">
// allow: SIZE_OK — one cohesive timings editor; the bulk is presentational markup
// for the per-timing cards (frame/scope/duration + delegated SE and color editors).
import { computed, inject } from 'vue';
import { i18n } from '@core/i18n';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import type { FieldSchema } from '@core/schema/types';
import RmvaCommandObject from '../RmvaCommandObject.vue';

/**
 * RPG::Animation#@timings — semantic timing editor.
 *
 * A timing fires an SE and/or a flash at a fixed frame:
 * `{ frame, se: { name, volume, pitch }, flashScope, flashColor: { red, green,
 * blue, alpha }, flashDuration }`.
 *
 * The byte-safe export (`dbComplexExport` → `patchAnimationTimingsField`) patches
 * this array ALL-OR-NOTHING, creating native Timing/SE/Color objects for new
 * entries. The widget preserves fields it does not understand when editing
 * existing entries. Frame numbers are 0-based and bounded by
 * the sibling `frames` array read through the row context.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown; currentFrame?: number }>();
const emit = defineEmits<{ (e: 'update:modelValue', v: unknown): void; (e: 'select-frame', frame: number): void }>();

const $t = i18n.global.t;
const localized = (en: string, zh: string): string => i18n.global.locale.value === 'zh-CN' ? zh : en;

const rowContext = inject(ROW_CONTEXT_KEY, undefined);

const SCOPES: readonly number[] = [0, 1, 2, 3];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const numberField = (record: Record<string, unknown>, key: string, fallback: number): number => {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const timings = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);
function addTiming(): void {
  emit('update:modelValue', [...timings.value, { frame: props.currentFrame ?? 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 0, flashColor: { red: 255, green: 255, blue: 255, alpha: 255 }, flashDuration: 5 }]);
}
function removeTiming(index: number): void {
  emit('update:modelValue', timings.value.filter((_entry, position) => position !== index));
}

/** Animation length from the sibling `frames` field; absent outside SchemaForm. */
const frameCount = computed<number | undefined>(() => {
  const frames = rowContext?.row.value.frames;
  return Array.isArray(frames) ? frames.length : undefined;
});

const frameHint = computed<string>(() => {
  const count = frameCount.value;
  if (count === undefined) return localized('0-based frame index', '帧号从 0 开始');
  return localized(`0-based, ${count} frames`, `从 0 开始，共 ${count} 帧`);
});

interface TimingView {
  index: number;
  timing: Record<string, unknown> | undefined;
  frame: number;
  flashScope: number;
  flashDuration: number;
  se: Record<string, unknown> | undefined;
  flashColor: Record<string, unknown> | undefined;
  frameOutOfRange: boolean;
  /** Scalar keys the retained row lacks; the export blocks the whole field for these. */
  absentScalars: string[];
}

const SCALAR_FIELDS = ['frame', 'flashScope', 'flashDuration'] as const;

const entries = computed<TimingView[]>(() => timings.value.map((raw, index) => {
  const timing = isRecord(raw) ? raw : undefined;
  const frame = timing ? numberField(timing, 'frame', 0) : 0;
  const count = frameCount.value;
  return {
    index,
    timing,
    frame,
    flashScope: timing ? numberField(timing, 'flashScope', 0) : 0,
    flashDuration: timing ? numberField(timing, 'flashDuration', 0) : 0,
    se: timing && isRecord(timing.se) ? timing.se : undefined,
    flashColor: timing && isRecord(timing.flashColor) ? timing.flashColor : undefined,
    frameOutOfRange: timing !== undefined && count !== undefined && count > 0 && (frame < 0 || frame > count - 1),
    absentScalars: timing ? SCALAR_FIELDS.filter((key) => !Object.prototype.hasOwnProperty.call(timing, key)) : []
  };
}));

const replaceTiming = (index: number, timing: Record<string, unknown>): void => {
  const next = timings.value.slice();
  next[index] = timing;
  emit('update:modelValue', next);
};

/** Export writes only ivars the retained object already has; never synthesize a key. */
const patchTiming = (index: number, patch: Record<string, unknown>): void => {
  const current = timings.value[index];
  if (!isRecord(current)) return;
  const present = Object.fromEntries(
    Object.entries(patch).filter(([key]) => Object.prototype.hasOwnProperty.call(current, key))
  );
  if (Object.keys(present).length === 0) return;
  replaceTiming(index, { ...current, ...present });
};

/** Merge into an EXISTING nested object; never create one the row does not own. */
const patchNested = (index: number, key: 'se' | 'flashColor', patch: Record<string, unknown>): void => {
  const current = timings.value[index];
  if (!isRecord(current)) return;
  const child = current[key];
  if (!isRecord(child)) return;
  replaceTiming(index, { ...current, [key]: { ...child, ...patch } });
};

const setSe = (index: number, value: unknown): void => {
  if (isRecord(value)) patchNested(index, 'se', value);
};

const setFlashColor = (index: number, value: unknown): void => {
  if (isRecord(value)) patchNested(index, 'flashColor', value);
};

const clampFrame = (value: number): number => {
  const count = frameCount.value;
  const max = count === undefined || count === 0 ? Number.POSITIVE_INFINITY : count - 1;
  return Math.min(max, Math.max(0, value));
};

/** Export requires integers for frame/scope/duration; commit on change, not per keystroke. */
const setTimingNumber = (index: number, field: 'frame' | 'flashScope' | 'flashDuration', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement)) return;
  const parsed = Number(target.value);
  if (!Number.isFinite(parsed)) return;
  const rounded = Math.round(parsed);
  patchTiming(index, { [field]: field === 'frame' ? clampFrame(rounded) : Math.max(0, rounded) });
};
</script>

<template>
  <div
    class="rmva-animation-timings"
    :data-field="field.name"
  >
    <p class="rmva-animation-timings__hint">
      <button
        data-editor-action="add-timing"
        type="button"
        @click="addTiming"
      >
        {{ localized('Add timing', '新增时机') }}
      </button>
    </p>

    <p
      v-if="entries.length === 0"
      class="rmva-animation-timings__empty"
      data-empty-state="true"
    >
      {{ localized('This animation has no timings.', '此动画没有时机。') }}
    </p>

    <ol
      v-else
      class="rmva-animation-timings__list"
    >
      <li
        v-for="entry in entries"
        :key="entry.index"
        class="rmva-animation-timings__card"
        :data-timing-index="entry.index"
        :class="{ 'rmva-animation-timings__card--current': entry.frame === currentFrame }"
      >
        <header class="rmva-animation-timings__head">
          <strong>{{ localized('Timing', '时机') }} {{ entry.index + 1 }}</strong>
          <button
            data-editor-action="remove-timing"
            type="button"
            @click="removeTiming(entry.index)"
          >
            {{ localized('Delete', '删除') }}
          </button>
          <button
            type="button"
            class="rmva-animation-timings__badge"
            @click="emit('select-frame', entry.frame)"
          >
            {{ $t('schemaWidgets.animation.timingFrame') }} {{ entry.frame }}
          </button>
        </header>

        <p
          v-if="!entry.timing"
          class="rmva-animation-timings__warning"
          data-missing="timing"
        >
          {{ localized('This timing is not an object; it is left untouched.', '此时机不是对象，将保持原样。') }}
        </p>

        <template v-else>
          <p
            v-if="entry.absentScalars.length > 0"
            class="rmva-animation-timings__warning"
            data-warning="absent-scalars"
          >
            {{ localized('The export cannot write fields this timing does not carry: ', '导出无法写入此时机未包含的字段：') }}{{ entry.absentScalars.join(', ') }}
          </p>

          <div class="rmva-animation-timings__grid">
            <label class="rmva-animation-timings__field">
              <span>{{ $t('schemaWidgets.animation.timingFrame') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="frame"
                type="number"
                min="0"
                :max="frameCount !== undefined && frameCount > 0 ? frameCount - 1 : undefined"
                step="1"
                :value="entry.frame"
                :disabled="entry.absentScalars.includes('frame')"
                @change="setTimingNumber(entry.index, 'frame', $event)"
              >
              <small class="rmva-animation-timings__note">{{ frameHint }}</small>
            </label>

            <label class="rmva-animation-timings__field">
              <span>{{ $t('schemaWidgets.animation.flashScope') }}</span>
              <select
                class="schema-widget__control"
                data-timing-field="flash-scope"
                :value="entry.flashScope"
                :disabled="entry.absentScalars.includes('flashScope')"
                @change="setTimingNumber(entry.index, 'flashScope', $event)"
              >
                <option value="0">{{ $t('schemaWidgets.animation.flashNone') }}</option>
                <option value="1">{{ $t('schemaWidgets.animation.flashTarget') }}</option>
                <option value="2">{{ $t('schemaWidgets.animation.flashScreen') }}</option>
                <option value="3">{{ $t('schemaWidgets.animation.flashDelete') }}</option>
                <option
                  v-if="!SCOPES.includes(entry.flashScope)"
                  :value="entry.flashScope"
                >
                  {{ localized('Unsupported', '不支持') }}: {{ entry.flashScope }}
                </option>
              </select>
            </label>

            <label class="rmva-animation-timings__field">
              <span>{{ $t('schemaWidgets.animation.flashDuration') }}</span>
              <input
                class="schema-widget__control"
                data-timing-field="flash-duration"
                type="number"
                min="0"
                step="1"
                :value="entry.flashDuration"
                :disabled="entry.absentScalars.includes('flashDuration')"
                @change="setTimingNumber(entry.index, 'flashDuration', $event)"
              >
            </label>
          </div>

          <p
            v-if="entry.frameOutOfRange"
            class="rmva-animation-timings__warning"
            data-warning="frame-range"
          >
            {{ localized('This frame is outside the animation length; the timing will never fire.', '该帧超出动画长度，此时机不会触发。') }}
          </p>

          <section class="rmva-animation-timings__section">
            <span class="rmva-animation-timings__section-title">{{ localized('Sound effect (SE)', '音效 (SE)') }}</span>
            <RmvaCommandObject
              v-if="entry.se"
              kind="audio"
              directory="Audio/SE"
              inline
              :model-value="entry.se"
              @update:model-value="setSe(entry.index, $event)"
            />
            <p
              v-else
              class="rmva-animation-timings__missing"
              data-missing="se"
            >
              {{ localized('No sound data on this timing; it is left untouched.', '此时机没有音效数据，将保持原样。') }}
            </p>
          </section>

          <section class="rmva-animation-timings__section">
            <span class="rmva-animation-timings__section-title">{{ $t('schemaWidgets.animation.flashColor') }}</span>
            <RmvaCommandObject
              v-if="entry.flashColor"
              kind="color"
              inline
              :model-value="entry.flashColor"
              @update:model-value="setFlashColor(entry.index, $event)"
            />
            <p
              v-else
              class="rmva-animation-timings__missing"
              data-missing="flashColor"
            >
              {{ localized('No flash color data on this timing; it is left untouched.', '此时机没有闪烁颜色数据，将保持原样。') }}
            </p>
          </section>
        </template>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.rmva-animation-timings__card--current { background: var(--medot-raised, #21262d); }
.rmva-animation-timings__badge { color: var(--medot-accent-bright, #79c0ff); background: transparent; border: 1px solid var(--medot-border, #30363d); cursor: pointer; padding: 4px 8px; }
.rmva-animation-timings__badge:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); }
.rmva-animation-timings {
  display: grid;
  gap: 10px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-animation-timings__hint,
.rmva-animation-timings__empty,
.rmva-animation-timings__missing,
.rmva-animation-timings__warning,
.rmva-animation-timings__note {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
}

.rmva-animation-timings__hint,
.rmva-animation-timings__empty,
.rmva-animation-timings__missing,
.rmva-animation-timings__note {
  color: var(--medot-muted, #8b949e);
}

.rmva-animation-timings__hint {
  padding: 8px 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
}

.rmva-animation-timings__empty,
.rmva-animation-timings__missing {
  font-style: italic;
}

.rmva-animation-timings__warning {
  color: var(--medot-warning, #d29922);
}

.rmva-animation-timings__list {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rmva-animation-timings__card {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
}

.rmva-animation-timings__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rmva-animation-timings__badge {
  padding: 2px 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-accent, #58a6ff);
  font-size: 11px;
  font-weight: 700;
}

.rmva-animation-timings__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.rmva-animation-timings__field,
.rmva-animation-timings__section {
  display: grid;
  gap: 5px;
}

.rmva-animation-timings__field {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
}

.rmva-animation-timings__section-title {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 700;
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

.schema-widget__control:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
