<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

type TermGroupKey = 'basic' | 'params' | 'etypes' | 'commands';

interface TermGroupDef {
  key: TermGroupKey;
  label: string;
}

interface TermGroup {
  key: TermGroupKey;
  label: string;
  terms: string[];
}

interface TermsValue {
  basic?: unknown;
  params?: unknown;
  etypes?: unknown;
  commands?: unknown;
  [key: string]: unknown;
}

const GROUP_DEFS: readonly TermGroupDef[] = [
  { key: 'basic', label: 'Basic' },
  { key: 'params', label: 'Params' },
  { key: 'etypes', label: 'Equip Types' },
  { key: 'commands', label: 'Commands' }
];

const isTermsValue = (value: unknown): value is TermsValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const termsArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => typeof item === 'string' ? item : String(item ?? ''));
};

const groups = computed<TermGroup[]>(() => {
  if (!isTermsValue(props.modelValue)) return [];
  const value = props.modelValue;

  return GROUP_DEFS.map((group) => ({
    ...group,
    terms: termsArray(value[group.key])
  }));
});

const hasTerms = computed<boolean>(() => groups.value.some((group) => group.terms.length > 0));

const handleTermInput = (groupKey: TermGroupKey, index: number, event: Event): void => {
  if (!isTermsValue(props.modelValue)) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  const currentTerms = termsArray(props.modelValue[groupKey]);
  emit('update:modelValue', {
    ...props.modelValue,
    [groupKey]: currentTerms.map((term, termIndex) => termIndex === index ? target.value : term)
  });
};
</script>

<template>
  <div
    class="rmva-terms-widget"
    :data-field="field.name"
  >
    <template v-if="hasTerms">
      <section
        v-for="group in groups"
        :key="group.key"
        class="rmva-terms-widget__group"
      >
        <h4 class="rmva-terms-widget__label">
          {{ group.label }}
        </h4>
        <div class="rmva-terms-widget__terms">
          <label
            v-for="(term, index) in group.terms"
            :key="`${group.key}-${index}`"
            class="rmva-terms-widget__term"
          >
            <span class="rmva-terms-widget__term-label">{{ term.length > 0 ? term : `#${index + 1}` }}</span>
            <input
              class="rmva-terms-widget__input"
              type="text"
              :data-group="group.key"
              :data-index="index"
              :value="term"
              @input="handleTermInput(group.key, index, $event)"
            >
          </label>
        </div>
      </section>
    </template>
    <p
      v-else
      class="rmva-terms-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-terms-widget {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-terms-widget__group {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px;
}

.rmva-terms-widget__label {
  margin: 0 0 6px;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.rmva-terms-widget__terms {
  display: grid;
  gap: 6px;
}

.rmva-terms-widget__term {
  display: grid;
  grid-template-columns: minmax(72px, 0.42fr) minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.rmva-terms-widget__term-label {
  overflow: hidden;
  color: var(--medot-accent, #58a6ff);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-terms-widget__input {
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

.rmva-terms-widget__input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

@container database-field (max-width: 500px) {
  .rmva-terms-widget { grid-template-columns: minmax(0, 1fr); }
}
.rmva-terms-widget__empty {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}
</style>
