<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

type NamedListValue = Array<string | null>;

interface NamedEntry {
  index: number;
  name: string;
}

const namedList = computed<NamedListValue>(() => {
  if (!Array.isArray(props.modelValue)) return [null];
  const result = props.modelValue.map((entry, index) => {
    if (index === 0) return null;
    return typeof entry === 'string' ? entry : '';
  });
  return result.length > 0 ? result : [null];
});

const entries = computed<NamedEntry[]>(() => {
  return namedList.value.slice(1).map((name, offset) => ({ index: offset + 1, name: name ?? '' }));
});

const emitList = (next: NamedListValue): void => {
  emit('update:modelValue', next.map((entry, index) => index === 0 ? null : (entry ?? '')));
};

const handleInput = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  const next = namedList.value.slice();
  next[0] = null;
  next[index] = target.value;
  emitList(next);
};

const handleAdd = (): void => {
  emitList([...namedList.value, '']);
};

const handleRemove = (index: number): void => {
  emitList([null, ...namedList.value.slice(1).filter((_entry, offset) => offset + 1 !== index)]);
};
</script>

<template>
  <div
    class="rmva-named-list-widget"
    :data-field="field.name"
  >
    <div
      v-for="entry in entries"
      :key="entry.index"
      class="rmva-named-list-widget__row"
    >
      <span class="rmva-named-list-widget__chip">{{ entry.index }}:</span>
      <input
        class="rmva-named-list-widget__input"
        type="text"
        :data-entry-index="entry.index"
        :value="entry.name"
        @input="handleInput(entry.index, $event)"
      >
      <button
        class="rmva-named-list-widget__button"
        :aria-label="$t('common.remove')"
        :title="$t('common.remove')"
        type="button"
        @click="handleRemove(entry.index)"
      >
        ×
      </button>
    </div>
    <p
      v-if="entries.length === 0"
      class="rmva-named-list-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
    <button
      class="rmva-named-list-widget__button rmva-named-list-widget__button--add"
      type="button"
      @click="handleAdd"
    >
      Add
    </button>
  </div>
</template>

<style scoped>
.rmva-named-list-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-named-list-widget__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.rmva-named-list-widget__chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.rmva-named-list-widget__input {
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

.rmva-named-list-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-named-list-widget__button {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, color 0.16s ease;
}

.rmva-named-list-widget__button:hover,
.rmva-named-list-widget__button:focus {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-named-list-widget__button--add {
  align-self: flex-start;
}

.rmva-named-list-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}
.rmva-named-list-widget__row { position: relative; padding-right: 38px; }
.rmva-named-list-widget__row > .rmva-named-list-widget__button { position: absolute; top: 5px; right: 5px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ui-radius, 0px); background: transparent; color: var(--medot-muted, #8b949e); font-size: 18px; line-height: 1; display: grid; place-items: center; }
.rmva-named-list-widget__row > .rmva-named-list-widget__button:hover, .rmva-named-list-widget__row > .rmva-named-list-widget__button:focus-visible { background: var(--medot-raised, #21262d); color: var(--medot-danger, #f85149); outline: 1px solid var(--medot-danger, #f85149); }
</style>
