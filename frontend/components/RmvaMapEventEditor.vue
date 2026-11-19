<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import EventLogicEditor from '@core/components/EventLogicEditor.vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { getEventService } from '@core/services/EventFileService';
import type { EventDefinition } from '@core/types/eventFile';
import type { JsonGraph } from '../eventCommands';
import { commandListToFlow, flowToCommandList, mapEventPageId, parseMapEventPageId } from '../database/eventConvert';
import { newEventPage, pageGraph, pageHasConditions } from '../database/eventPage';
import { readRmvaState, independentGraph } from '../projectWorkflow';
import RmvaLegacyEventView from './RmvaLegacyEventView.vue';
import RmvaEventPageSettings from './RmvaEventPageSettings.vue';
import { ensureRmvaEventNodesRegistered } from '../nodes/registerRmvaNodes';

const props = defineProps<{ eventId: string }>();
ensureRmvaEventNodesRegistered('rmva-support');
const emit = defineEmits<{ (event: 'close'): void }>();
const store = useProjectStore();
const editor = ref<InstanceType<typeof EventLogicEditor> | null>(null);
const view = ref<'graph' | 'alternate'>('graph');
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const parsed = computed(() => parseMapEventPageId(props.eventId));
const mapId = computed(() => parsed.value?.mapId ?? store.currentMapId);
const eventKey = computed(() => parsed.value?.eventId ?? props.eventId);
const event = computed(() => store.project.maps[mapId.value]?.events?.[eventKey.value]);
const pages = computed(() => event.value?.pages ?? []);
const activeIndex = computed(() => Math.max(0,pages.value.findIndex(page => page.documentId === props.eventId)));
const settings = ref<JsonGraph | null>(null);
const busy = ref(false);
const error = ref('');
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
      const map = pageGraph(root);
      const events = map?.ivars?.['@events'];
      const resolved = events && typeof events === 'object' ? Object.fromEntries(Object.entries(events)) : {};
      const pairs = Array.isArray(resolved.entries) ? resolved.entries : [];
      const pair = pairs.find(entry => Array.isArray(entry) && Number(entry[0]) === Number(eventKey.value));
      const nativeEvent = Array.isArray(pair) ? pageGraph(pair[1],root) : null;
      const nativePages = nativeEvent?.ivars?.['@pages'];
      const items = nativePages && typeof nativePages === 'object' && 'items' in nativePages && Array.isArray(nativePages.items) ? nativePages.items : [];
      native = pageGraph(items[activeIndex.value],root) ?? newEventPage();
    }
    if (token !== generation) return;
    settings.value = native;
    if (event.value && !event.value.pages?.length) event.value.pages = [{ pageIndex: 0, documentId: props.eventId, triggerType: event.value.triggerType, hasCondition: pageHasConditions(native) }];
  } catch (cause) { if (token === generation) error.value = cause instanceof Error ? cause.message : String(cause); }
}, { immediate: true });

async function beforeSave(document: EventDefinition): Promise<EventDefinition> {
  if (!settings.value) throw new Error(error.value || 'Event page is not loaded');
  const values = settings.value.ivars ?? {};
  for (const [key,min,max] of [['@move_type',0,3],['@move_speed',1,6],['@move_frequency',1,5],['@priority_type',0,2],['@trigger',0,4]] as const) {
    const value = values[key]; if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid event page setting: ${key}`);
  }
  const summary = pages.value[activeIndex.value];
  const trigger = Number(settings.value.ivars?.['@trigger']);
  if (summary) { summary.triggerType = trigger === 1 || trigger === 2 ? 'Touch' : trigger === 3 || trigger === 4 ? 'Auto' : 'Action'; summary.hasCondition = pageHasConditions(settings.value); }
  if (event.value && activeIndex.value === 0 && summary) event.value.triggerType = summary.triggerType;
  return { ...document, templateData: { ...document.templateData, page: settings.value } };
}
async function selectPage(index: number): Promise<void> {
  if (busy.value || index === activeIndex.value) return;
  busy.value = true;
  try { if (await editor.value?.saveCurrent()) store.activeEventId = pages.value[index].documentId; }
  finally { busy.value = false; }
}
async function addPage(copy: boolean): Promise<void> {
  if (busy.value || !event.value) return;
  busy.value = true; error.value = '';
  try {
    if (!await editor.value?.saveCurrent()) return;
    const service = getEventService();
    const existing = await service.loadEventData(props.eventId);
    if (!existing) throw new Error('Current event page is missing');
    const suffixes = pages.value.map(page => parseMapEventPageId(page.documentId)?.pageIndex ?? 0);
    let suffix = Math.max(...suffixes,0) + 1;
    let id = mapEventPageId(mapId.value,eventKey.value,suffix);
    while (await service.exists(id)) id = mapEventPageId(mapId.value,eventKey.value,++suffix);
    const copied = copy ? independentGraph(Object.fromEntries(Object.entries(existing))) : null;
    const page = copy ? pageGraph(copied?.templateData && typeof copied.templateData === 'object' && 'page' in copied.templateData ? copied.templateData.page : settings.value) : newEventPage();
    if (!page) throw new Error('Cannot copy event page');
    const now = new Date().toISOString();
    const document: EventDefinition = { metadata: { id, name: existing.metadata.name, createdAt: now, updatedAt: now, version: 1 }, logic: copy ? JSON.parse(JSON.stringify(copied?.logic)) : commandListToFlow([{code:0,indent:0,parameters:[]}]), templateData: { page } };
    await service.saveEventData(id,document);
    const trigger = Number(page.ivars?.['@trigger']);
    event.value.pages = [...pages.value,{ pageIndex: pages.value.length, documentId: id, triggerType: trigger === 1 || trigger === 2 ? 'Touch' : trigger >= 3 ? 'Auto' : 'Action', hasCondition: pageHasConditions(page) }];
    event.value.pageCount = event.value.pages.length;
    store.activeEventId = id;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
  finally { busy.value = false; }
}
async function deletePage(): Promise<void> {
  if (busy.value || !event.value || pages.value.length <= 1) return;
  const previousIndex = activeIndex.value;
  busy.value = true; error.value = '';
  try {
    await getEventService().deleteEvent(props.eventId);
    const remaining = pages.value.filter(page => page.documentId !== props.eventId).map((page,pageIndex) => ({ ...page,pageIndex }));
    event.value.pages = remaining; event.value.pageCount = remaining.length;
    store.activeEventId = remaining[Math.min(previousIndex,remaining.length-1)].documentId;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
  finally { busy.value = false; }
}
</script>

<template>
  <EventLogicEditor
    v-if="event"
    :key="eventId"
    ref="editor"
    :event-id="eventId"
    :view="view"
    :before-save="beforeSave"
    :prepare-flow="flow => commandListToFlow(flowToCommandList(flow))"
    :history-data="settings"
    @restore-history-data="settings = pageGraph($event)"
    @saved="store.bumpResourceVersion()"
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
            :disabled="busy"
            @click="selectPage(index)"
          >
            {{ index + 1 }}{{ page.hasCondition ? ' •' : '' }}
          </button>
        </nav>
        <span data-testid="page-meta">{{ chinese ? '事件页' : 'Page' }} {{ activeIndex + 1 }}</span>
        <button
          type="button"
          :disabled="busy || !settings"
          @click="addPage(false)"
        >
          {{ chinese ? '新增页' : 'New page' }}
        </button>
        <button
          type="button"
          :disabled="busy || !settings"
          @click="addPage(true)"
        >
          {{ chinese ? '复制页' : 'Copy page' }}
        </button>
        <button
          type="button"
          :disabled="busy || pages.length <= 1"
          @click="deletePage"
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
          @click="view = 'graph'"
        >
          {{ chinese ? '连接图' : 'Graph' }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="view === 'alternate'"
          :aria-pressed="view === 'alternate'"
          @click="view = 'alternate'"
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
    :event-id="eventId"
    :prepare-flow="flow => commandListToFlow(flowToCommandList(flow))"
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
