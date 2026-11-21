<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import { commonEventId } from '../../database/eventConvert';
import { COMMON_EVENT_PAGE_KEY, commonCommands } from '../../database/eventDatabaseDrafts';
import { commitDatabaseCommands } from '../../database/eventDatabaseOwner';
import type { RmvaEventCommand } from '../../eventCommands';
import RmvaDatabaseCommandEditor from './RmvaDatabaseCommandEditor.vue';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();
const $t = i18n.global.t;

const rowContext = inject(ROW_CONTEXT_KEY, undefined);

const rowId = computed<string | null>(() => {
  const id = rowContext?.row.value.id;
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
});

const commands = computed(() => commonCommands(props.modelValue));
const closedKey = ref<string | null>(null);
const commandCount = computed(() => commands.value?.length ?? (Array.isArray(props.modelValue) ? props.modelValue.length : 0));
const editor = computed(() => {
  const id = rowId.value;
  if (id === null || !commands.value) return null;
  const basis = JSON.stringify(commands.value);
  return { key: JSON.stringify([id, basis]), id: commonEventId(id), commands: commands.value,
    save: (next: RmvaEventCommand[]) => commitDatabaseCommands({ table: 'common_events', rowId: id, pageKey: COMMON_EVENT_PAGE_KEY }, basis, next) };
});
</script>

<template>
  <div
    class="rmva-common-event-widget"
    :data-field="field.name"
  >
    <RmvaDatabaseCommandEditor
      v-if="editor && editor.key !== closedKey"
      :key="editor.key"
      :commands="editor.commands"
      :event-id="editor.id"
      inline
      :commit="editor.save"
      @close="closedKey = editor.key"
    />
    <button
      v-else-if="editor"
      type="button"
      @click="closedKey = null"
    >
      {{ i18n.global.locale.value === 'zh-CN' ? '编辑事件指令' : 'Edit event commands' }}
    </button>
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
