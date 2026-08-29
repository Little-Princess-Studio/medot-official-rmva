<script setup lang="ts">
import { computed, inject } from 'vue';
import { i18n } from '../../../../i18n';
import type { FieldSchema } from '../../../../schema/types';
import { ROW_CONTEXT_KEY } from '../../../../schema/rowContext';
import { useEditorApi } from '../../../../store/editorApi';
import { commonEventId } from '../../database/eventConvert';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const $t = i18n.global.t;

// Read the sibling `id` from row-context so we can open the matching
// `common-<id>.event.json` flowchart the importer created. Degrades gracefully
// (no button target) when used outside a SchemaForm (e.g. a unit test).
const rowContext = inject(ROW_CONTEXT_KEY, undefined);
const editorApi = useEditorApi();

const rowId = computed<string | null>(() => {
  const id = rowContext?.row.value.id;
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
});

const commandCount = computed<number>(() => {
  return Array.isArray(props.modelValue) ? props.modelValue.length : 0;
});

const canOpen = computed<boolean>(() => rowId.value !== null);

const openFlowchart = (): void => {
  if (rowId.value === null) return;
  editorApi.activeEventId.value = commonEventId(rowId.value);
};
</script>

<template>
  <div
    class="rmva-common-event-widget"
    :data-field="field.name"
  >
    <div class="rmva-common-event-widget__row">
      <button
        type="button"
        class="rmva-common-event-widget__open"
        :disabled="!canOpen"
        data-testid="open-common-event-flowchart"
        @click="openFlowchart"
      >
        {{ $t('schemaWidgets.commonEvent.openFlowchart') }}
      </button>
      <span class="rmva-common-event-widget__count">{{ commandCount }} {{ $t('schemaWidgets.commonEvent.commands') }}</span>
    </div>
    <p class="rmva-common-event-widget__hint">
      {{ $t('schemaWidgets.commonEvent.flowchartHint') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-common-event-widget {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rmva-common-event-widget__row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rmva-common-event-widget__open {
  background: #238636;
  border: 1px solid #2ea043;
  color: #ffffff;
  border-radius: 8px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease;
}

.rmva-common-event-widget__open:hover:not(:disabled) {
  background: #2ea043;
}

.rmva-common-event-widget__open:disabled {
  background: #21262d;
  border-color: #30363d;
  color: #8b949e;
  cursor: not-allowed;
}

.rmva-common-event-widget__count {
  color: #8b949e;
  font-size: 12px;
}

.rmva-common-event-widget__hint {
  margin: 0;
  color: #8b949e;
  font-size: 12px;
  line-height: 1.4;
}
</style>
