<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import EventLogicEditor, { type EventLogicDraftView } from '@core/components/EventLogicEditor.vue';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { useProjectStore } from '@core/store/useProjectStore';
import { getEventService } from '@core/services/EventFileService';
import type { LogicFlow } from '@core/types/event';
import type { EventDefinition } from '@core/types/eventFile';
import type { JsonGraph } from '../eventCommands';
import { commandListToFlow, flowToCommandList, parseMapEventPageId } from '../database/eventConvert';
import { readRmvaGraphProjection } from '../database/eventGraphCommands';
import { pageGraph, pageHasConditions } from '../database/eventPage';
import { readRmvaState } from '../projectWorkflow';
import RmvaLegacyEventView from './RmvaLegacyEventView.vue';
import RmvaEventPageSettings from './RmvaEventPageSettings.vue';
import { ensureRmvaEventNodesRegistered } from '../nodes/registerRmvaNodes';
import { registerRmvaEventGraphView } from '../eventGraphView';
import { createRmvaPageViewOwner, registerRmvaPageView, type RmvaPageViewMode } from '../eventPageView';
import { applyRmvaPageLifecycle } from '../eventPageLifecycle';
import { nativePageSettings, withRmvaPageSettings } from '../eventPageSettingsDraft';

const props = defineProps<{ eventId: string }>();
ensureRmvaEventNodesRegistered('rmva-support');
const emit = defineEmits<{ (event: 'close'): void }>();
const store = useProjectStore();
const editor = ref<InstanceType<typeof EventLogicEditor> | null>(null);
const view = ref<RmvaPageViewMode>('graph');
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const parsed = computed(() => parseMapEventPageId(props.eventId));
const mapId = computed(() => parsed.value?.mapId ?? store.currentMapId);
const eventKey = computed(() => parsed.value?.eventId ?? props.eventId);
const event = computed(() => store.project.maps[mapId.value]?.events?.[eventKey.value]);
const pages = computed(() => event.value?.pages?.length ? event.value.pages : event.value ? [{
  pageIndex: 0, documentId: event.value.eventId, triggerType: event.value.triggerType, hasCondition: false
}] : []);
const activeIndex = computed(() => Math.max(0,pages.value.findIndex(page => page.documentId === props.eventId)));
const settings = ref<JsonGraph | null>(null);
const busy = ref(false);
const error = ref('');
const bindGraphView = computed(() => {
  const project = store.project;
  const documentId = props.eventId;
  const provider = pluginRegistry.getPlugin('rmva-support');
  return (draft: EventLogicDraftView) => {
    const ready = () => store.project === project && props.eventId === documentId && settings.value !== null;
    const unbindGraph = provider && registerRmvaEventGraphView(project, provider, documentId, {
      canInstall: revision => store.project === project && props.eventId === documentId && !busy.value
        && (!event.value || settings.value !== null) && draft.canInstall(revision),
      install: draft.install
    });
    const unbindPage = event.value && registerRmvaPageView(project, {
      documentId, provider, view: draft, ready,
      presentation: { read: () => view.value, set: mode => { view.value = mode; } },
      setBusy: value => { busy.value = value; }
    });
    return () => { if (unbindGraph) unbindGraph(); if (unbindPage) unbindPage(); };
  };
});
let generation = 0;
watch(() => props.eventId, async () => {
  const token = ++generation;
  settings.value = null; error.value = '';
  if (!event.value) return;
  try {
    const document = await getEventService().loadEventData(props.eventId);
    let native = pageGraph(document?.templateData?.page);
    if (!native) {
      const { state } = await readRmvaState(store.project.projectPath);
      const mapNumber = store.project.maps[mapId.value]?.formatData?.rmvaMapId ?? mapId.value;
      const root = state.graphs[`Map${String(mapNumber).padStart(3,'0')}.rvdata2`];
      native = nativePageSettings(root, eventKey.value, activeIndex.value);
    }
    if (token !== generation) return;
    settings.value = native;
  } catch (cause) { if (token === generation) error.value = cause instanceof Error ? cause.message : String(cause); }
}, { immediate: true });

async function beforeSave(document: EventDefinition): Promise<EventDefinition> {
  if (!event.value) return document;
  if (!settings.value) throw new Error(error.value || 'Event page is not loaded');
  return withRmvaPageSettings(document, settings.value);
}
function savedPage(): void {
  if (!event.value || !settings.value) return;
  const trigger = Number(settings.value.ivars?.['@trigger']);
  const triggerType = trigger === 1 || trigger === 2 ? 'Touch' : trigger === 3 || trigger === 4 ? 'Auto' : 'Action';
  const summary = event.value.pages?.[activeIndex.value];
  if (summary) { summary.triggerType = triggerType; summary.hasCondition = pageHasConditions(settings.value); }
  else if (!event.value.pages?.length) event.value.pages = [{ pageIndex: 0, documentId: props.eventId, triggerType, hasCondition: pageHasConditions(settings.value) }];
  if (activeIndex.value === 0) event.value.triggerType = triggerType;
  store.bumpResourceVersion();
}
function prepareFlow(flow: LogicFlow): LogicFlow {
  // A valid native graph already contains the retained rows. Rebuilding it on
  // open would renumber IDs and discard layout saved by the owner or the UI.
  try { readRmvaGraphProjection(flow); return flow; }
  catch { return commandListToFlow(flowToCommandList(flow)); }
}
async function pageAction(action: () => unknown): Promise<void> {
  if (busy.value) return;
  error.value = '';
  try {
    await action();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
}
const target = computed(() => ({ mapId: mapId.value, eventId: eventKey.value }));
const pageOwner = () => createRmvaPageViewOwner(store.project.projectPath);
async function changePages(action: 'create' | 'duplicate' | 'delete'): Promise<void> {
  const project = store.project;
  const page = props.eventId;
  const placement = event.value;
  const location = target.value;
  // A map gesture can place an event before its first document exists. Let the
  // mounted editor write this implicit page through its ordinary beforeSave.
  if (!placement?.pages?.length && action !== 'delete' && !await getEventService().loadEventData(page)) {
    if (store.project !== project || store.activeEventId !== page || event.value !== placement || !await editor.value?.saveCurrent()) return;
  }
  if (store.project === project && store.activeEventId === page) await applyRmvaPageLifecycle(location, action);
}
</script>

<template>
  <EventLogicEditor
    v-if="event"
    :key="eventId"
    ref="editor"
    :event-id="eventId"
    :view="view === 'legacy' ? 'alternate' : 'graph'"
    :before-save="beforeSave"
    :register-draft-view="bindGraphView"
    :prepare-flow="prepareFlow"
    :history-data="settings"
    @restore-history-data="settings = pageGraph($event)"
    @saved="savedPage"
    @close="emit('close')"
  >
    <template #page-controls>
      <div class="rmva-page-toolbar">
        <nav
          data-testid="page-tabs"
          :aria-label="chinese ? '事件页' : 'Event pages'"
        >
          <button
            v-for="(page,index) in pages"
            :key="page.documentId"
            :data-page-index="index"
            type="button"
            :aria-pressed="index === activeIndex"
            :disabled="busy || !settings"
            @click="pageAction(() => pageOwner().select(target, page.documentId))"
          >
            {{ index + 1 }}{{ page.hasCondition ? ' •' : '' }}
          </button>
        </nav>
        <span data-testid="page-meta">{{ chinese ? '事件页' : 'Page' }} {{ activeIndex + 1 }}</span>
        <button
          type="button"
          :disabled="busy || !settings"
          @click="pageAction(() => changePages('create'))"
        >
          {{ chinese ? '新增页' : 'New page' }}
        </button>
        <button
          type="button"
          :disabled="busy || !settings"
          @click="pageAction(() => changePages('duplicate'))"
        >
          {{ chinese ? '复制页' : 'Copy page' }}
        </button>
        <button
          type="button"
          :disabled="busy || pages.length <= 1"
          @click="pageAction(() => changePages('delete'))"
        >
          {{ chinese ? '删除页' : 'Delete page' }}
        </button>
        <span
          v-if="error"
          role="alert"
        >{{ error }}</span>
      </div>
    </template>
    <template #trigger-controls>
      <span />
    </template>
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
          :aria-pressed="view === 'graph'"
          :disabled="busy || !settings"
          @click="pageAction(() => pageOwner().present(target, 'graph'))"
        >
          {{ chinese ? '连接图' : 'Graph' }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="view === 'legacy'"
          :aria-pressed="view === 'legacy'"
          :disabled="busy || !settings"
          @click="pageAction(() => pageOwner().present(target, 'legacy'))"
        >
          {{ chinese ? '原版顺序视图' : 'Legacy view' }}
        </button>
      </div>
    </template>
    <template #editor-sidebar>
      <RmvaEventPageSettings
        v-if="settings"
        v-model="settings"
      />
      <aside
        v-else
        class="rmva-page-loading"
      >
        {{ error || (chinese ? '正在读取事件页…' : 'Loading event page…') }}
      </aside>
    </template>
    <template #alternate-view="{ flow, updateFlow }">
      <RmvaLegacyEventView
        :flow="flow"
        @update-flow="updateFlow"
      />
    </template>
  </EventLogicEditor>
  <EventLogicEditor
    v-else
    :key="eventId"
    :event-id="eventId"
    :before-save="beforeSave"
    :register-draft-view="bindGraphView"
    :prepare-flow="prepareFlow"
    @close="emit('close')"
  />
</template>

<style scoped>
.rmva-page-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); }
.rmva-page-toolbar nav, .rmva-page-views { display: flex; gap: 4px; }
.rmva-page-views { gap: 0; }
.rmva-page-views button { border: 0; border-radius: 0; background: transparent; padding: 10px 18px; border-bottom: 2px solid transparent; min-height: 40px; }
.rmva-page-views button[aria-selected='true'] { background: var(--medot-raised, #21262d); border-bottom-color: var(--medot-accent, #58a6ff); color: var(--medot-accent-bright, #79c0ff); }
button { min-height: 30px; padding: 5px 10px; border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); font: inherit; cursor: pointer; }
button[aria-pressed='true'] { border-color: var(--medot-accent, #58a6ff); background: var(--medot-raised, #21262d); }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
[role='alert'] { color: var(--medot-danger-text, #ff7b72); overflow-wrap: anywhere; }
.rmva-page-loading { width: 340px; padding: 16px; color: var(--medot-muted, #8b949e); }
</style>
