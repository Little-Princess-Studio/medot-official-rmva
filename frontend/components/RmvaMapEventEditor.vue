<script setup lang="ts">
/**
 * Page-tab wrapper around the native `EventLogicEditor`.
 *
 * RMVA map events have >=1 page, each with its own appearance condition + command
 * list. The importer writes one `.event.json` per page under a document id of the
 * form `map{mapId}-ev{eventId}-p{pageIndex}` (see `mapEventPageId`), and the map
 * editor opens the FIRST page's document id. This wrapper reads the sibling page
 * summaries from the store's current-map event, renders a tab strip, and swaps the
 * inner editor's `eventId` between page documents on tab click. When the active id
 * is NOT a map-event-page id (a common event, or a freshly-created bare id) it
 * degrades to a plain `EventLogicEditor`.
 *
 * V1 scope: command-list (flowchart) editing per page only. Page appearance
 * conditions/graphics/trigger are shown read-only; page add/remove is deferred.
 */
import { computed } from 'vue';
import EventLogicEditor from '../../../components/EventLogicEditor.vue';
import { useProjectStore, type MapEventPageSummary } from '../../../store/useProjectStore';
import { parseMapEventPageId } from '../database/eventConvert';

const props = defineProps<{ eventId: string }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const store = useProjectStore();

const TRIGGER_LABEL: Readonly<Record<MapEventPageSummary['triggerType'], string>> = {
  Action: 'Action',
  Touch: 'Touch',
  Auto: 'Auto/Parallel'
};

/** Parsed `{ mapId, eventId, pageIndex }` when the active id is a map-event page. */
const parsed = computed(() => parseMapEventPageId(props.eventId));

/** Sibling page summaries of the active event, from the store's current map. */
const pages = computed<MapEventPageSummary[]>(() => {
  const info = parsed.value;
  if (info === null) return [];
  const map = store.project.maps[info.mapId] ?? store.project.maps[store.currentMapId];
  const event = map?.events?.[info.eventId];
  return event?.pages ?? [];
});

/** True when the active event genuinely has >1 editable page (tabs worth showing). */
const showTabs = computed(() => parsed.value !== null && pages.value.length > 1);

const activePageIndex = computed(() => parsed.value?.pageIndex ?? 0);

const activePage = computed<MapEventPageSummary | undefined>(() =>
  pages.value.find((page) => page.pageIndex === activePageIndex.value)
);

function selectPage(page: MapEventPageSummary): void {
  if (page.documentId === props.eventId) return;
  // Swap the active editor document id; `:key` remounts the inner editor so it
  // loads the newly-selected page's flowchart cleanly.
  store.activeEventId = page.documentId;
}
</script>

<template>
  <div class="rmva-map-event-editor">
    <nav
      v-if="showTabs"
      class="rmva-map-event-editor__tabs"
      data-testid="page-tabs"
    >
      <button
        v-for="page in pages"
        :key="page.documentId"
        type="button"
        class="rmva-map-event-editor__tab"
        :class="{ 'rmva-map-event-editor__tab--active': page.pageIndex === activePageIndex }"
        :data-page-index="page.pageIndex"
        :aria-pressed="page.pageIndex === activePageIndex"
        @click="selectPage(page)"
      >
        <span class="rmva-map-event-editor__tab-num">{{ page.pageIndex + 1 }}</span>
        <span
          v-if="page.hasCondition"
          class="rmva-map-event-editor__tab-cond"
          title="Has appearance condition"
        >•</span>
      </button>
    </nav>

    <div
      v-if="showTabs && activePage"
      class="rmva-map-event-editor__meta"
      data-testid="page-meta"
    >
      <span class="rmva-map-event-editor__meta-item">Page {{ activePageIndex + 1 }}</span>
      <span class="rmva-map-event-editor__meta-item">Trigger: {{ TRIGGER_LABEL[activePage.triggerType] }}</span>
      <span
        v-if="activePage.hasCondition"
        class="rmva-map-event-editor__meta-item rmva-map-event-editor__meta-item--cond"
      >
        Condition set
      </span>
    </div>

    <EventLogicEditor
      :key="eventId"
      :event-id="eventId"
      class="rmva-map-event-editor__inner"
      @close="emit('close')"
    />
  </div>
</template>

<style scoped>
.rmva-map-event-editor {
  display: contents;
}

.rmva-map-event-editor__tabs {
  position: fixed;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1100;
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: #161b22;
  border: 1px solid #30363d;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
}

.rmva-map-event-editor__tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 34px;
  justify-content: center;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: #0d1117;
  color: #8b949e;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}

.rmva-map-event-editor__tab:hover {
  color: #e6edf3;
  border-color: #30363d;
}

.rmva-map-event-editor__tab--active {
  color: #e6edf3;
  background: rgba(88, 166, 255, 0.16);
  border-color: #58a6ff;
}

.rmva-map-event-editor__tab-cond {
  color: #58a6ff;
  font-size: 15px;
  line-height: 1;
}

.rmva-map-event-editor__meta {
  position: fixed;
  top: 54px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1100;
  display: flex;
  gap: 12px;
  padding: 4px 12px;
  border-radius: 8px;
  background: rgba(22, 27, 34, 0.92);
  border: 1px solid #30363d;
  color: #8b949e;
  font-size: 12px;
}

.rmva-map-event-editor__meta-item--cond {
  color: #58a6ff;
  font-weight: 600;
}
</style>
