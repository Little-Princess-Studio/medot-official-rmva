<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import { getEventService } from '@core/services/EventFileService';
import { commonEventId, commandListToEventDefinition, flowToCommandList } from '../../database/eventConvert';
import type { RmvaEventCommand } from '../../eventCommands';
import RmvaDatabaseCommandEditor from './RmvaDatabaseCommandEditor.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void }>();
const editing = ref<RmvaEventCommand[] | null>(null);
const error = ref('');

const $t = i18n.global.t;

// Read the sibling `id` from row-context so we can open the matching
// `common-<id>.event.json` flowchart the importer created. Degrades gracefully
// (no button target) when used outside a SchemaForm (e.g. a unit test).
const rowContext = inject(ROW_CONTEXT_KEY, undefined);

const rowId = computed<string | null>(() => {
  const id = rowContext?.row.value.id;
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
});

const commandCount = computed<number>(() => {
  return Array.isArray(props.modelValue) ? props.modelValue.length : 0;
});


const openFlowchart = async (): Promise<void> => {
  if (rowId.value === null) return;
  error.value = '';
  try {
    const document = await getEventService().loadEventData(commonEventId(rowId.value));
    editing.value = document ? flowToCommandList(document.logic) : [];
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
};
const save = async (commands: RmvaEventCommand[]): Promise<void> => {
  if (!rowId.value) return;
  try {
    const id = commonEventId(rowId.value);
    const service = getEventService();
    const existing = await service.loadEventData(id);
    const next = commandListToEventDefinition(id, String(rowContext?.row.value.name ?? id), commands, existing?.metadata);
    await service.saveEventData(id, { ...existing, ...next, metadata: { ...next.metadata, name: String(rowContext?.row.value.name ?? id) } });
    emit('update:modelValue', commands);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); throw cause; }
};
watch(rowId, () => { editing.value = null; void openFlowchart(); }, { immediate: true });
</script>

<template>
  <div
    class="rmva-common-event-widget"
    :data-field="field.name"
  >
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
    <RmvaDatabaseCommandEditor
      v-if="editing && rowId"
      :key="rowId"
      :commands="editing"
      :event-id="commonEventId(rowId)"
      inline
      :commit="save"
      @close="editing = null"
    />
    <span class="rmva-common-event-widget__count">{{ commandCount }} {{ $t('schemaWidgets.commonEvent.commands') }}</span>
    <p class="rmva-common-event-widget__hint">
      {{ i18n.global.locale.value === 'zh-CN' ? '使用与战斗事件相同的编辑器，可切换连接图和原版顺序视图。' : 'Use the same editor as battle events, with graph and legacy views.' }}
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
  background: var(--medot-success-solid, #238636);
  border: 1px solid var(--medot-success-hover, #2ea043);
  color: #ffffff;
  border-radius: var(--ui-radius, 0px);
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease;
}

.rmva-common-event-widget__open:hover:not(:disabled) {
  background: var(--medot-success-hover, #2ea043);
}

.rmva-common-event-widget__open:disabled {
  background: var(--medot-raised, #21262d);
  border-color: var(--medot-border, #30363d);
  color: var(--medot-muted, #8b949e);
  cursor: not-allowed;
}

.rmva-common-event-widget__count {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
}

.rmva-common-event-widget__hint {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  line-height: 1.4;
}
</style>
