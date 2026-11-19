<script setup lang="ts">
import { computed, ref } from 'vue';
import EventLogicEditor from '@core/components/EventLogicEditor.vue';
import type { LogicFlow } from '@core/types/event';
import { i18n } from '@core/i18n';
import { usePluginStore } from '@core/store/usePluginStore';
import { commandListToFlow, flowToCommandList } from '../../database/eventConvert';
import type { RmvaEventCommand } from '../../eventCommands';
import { ensureRmvaEventNodesRegistered } from '../../nodes/registerRmvaNodes';
import RmvaLegacyEventView from '../RmvaLegacyEventView.vue';

const props = defineProps<{ commands: RmvaEventCommand[]; eventId: string; inline?: boolean; commit?: (commands: RmvaEventCommand[]) => Promise<void> }>();
const emit = defineEmits<{ (event: 'save', commands: RmvaEventCommand[]): void; (event: 'close'): void }>();
ensureRmvaEventNodesRegistered('rmva-support');
usePluginStore().initializeFromRegistry();
const flow = commandListToFlow(props.commands);
const view = ref<'graph' | 'alternate'>(props.inline ? 'alternate' : 'graph');
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const save = async (value: LogicFlow): Promise<void> => {
    const commands = flowToCommandList(value);
    if (props.commit) await props.commit(commands);
    else emit('save', commands);
};
</script>
<template>
  <EventLogicEditor
    class="database-command-editor"
    :event-id="eventId"
    :parent-flow="flow"
    :view="view"
    :title="chinese ? '编辑事件指令' : 'Edit event commands'"
    :inline="inline"
    :commit-flow="save"
    @close="emit('close')"
  >
    <template #view-controls>
      <div
        class="rmva-page-views"
        role="tablist"
        :aria-label="chinese ? '事件视图' : 'Event views'"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="view === 'graph'"
          @click="view = 'graph'"
        >
          {{ chinese ? '连接图' : 'Graph' }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="view === 'alternate'"
          @click="view = 'alternate'"
        >
          {{ chinese ? '原版顺序视图' : 'Legacy view' }}
        </button>
      </div>
    </template>
    <template #alternate-view="{ flow: current, updateFlow }">
      <RmvaLegacyEventView
        :flow="current"
        @update-flow="updateFlow"
      />
    </template>
  </EventLogicEditor>
</template>
<style scoped>
.rmva-page-views { display: flex; gap: 0; }
.rmva-page-views button { border: 0; border-radius: 0; background: transparent; color: var(--medot-text-strong, #e6edf3); padding: 10px 18px; border-bottom: 2px solid transparent; min-height: 40px; font: inherit; cursor: pointer; }
.rmva-page-views button[aria-selected='true'] { background: var(--medot-raised, #21262d); border-bottom-color: var(--medot-raised, #21262d); color: var(--medot-accent-bright, #79c0ff); }
.database-command-editor :deep(.editor-ribbon) { border-bottom: 6px solid var(--medot-raised, #21262d); }
.rmva-page-views button:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: -2px; }
</style>
