<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { getEventService } from '@core/services/EventFileService';
import { pageGraph } from '../database/eventPage';
import { resolveGraphicUrl } from '../graphicResolver';
import type { JsonGraph } from '../eventCommands';

const props = defineProps<{ documentId: string; size: number; nativePage?: JsonGraph | null }>();
const store = useProjectStore();
const url = ref('');
const name = ref('');
const index = ref(0);
const dimensions = ref({ width: 0, height: 0 });
const error = ref('');
let generation = 0;
watch(() => [props.documentId, props.nativePage, store.project.projectPath, store.project.rtpPath, store.resourceVersion, store.activeEventId], async () => {
  const token = ++generation;
  error.value = '';
  try {
    const document = await getEventService().loadEventData(props.documentId);
    const page = pageGraph(document?.templateData?.page) ?? props.nativePage;
    const graphic = pageGraph(page?.ivars?.['@graphic'], page)?.ivars;
    const nextName = typeof graphic?.['@character_name'] === 'string' && !Number(graphic?.['@tile_id']) ? graphic['@character_name'] : '';
    const nextUrl = nextName ? await resolveGraphicUrl(nextName, 'Characters', store.project.assetConfig.tilesetsDir, store.project.rtpPath) : '';
    if (token !== generation) return;
    name.value = nextName; index.value = Number(graphic?.['@character_index'] ?? 0);
    if (url.value !== nextUrl) dimensions.value = { width: 0, height: 0 };
    url.value = nextUrl ?? '';
  } catch (cause: unknown) {
    if (token !== generation) return;
    url.value = ''; error.value = cause instanceof Error ? cause.message : String(cause);
  }
}, { immediate: true });
function loaded(event: Event): void {
  if (event.target instanceof HTMLImageElement) dimensions.value = { width: event.target.naturalWidth, height: event.target.naturalHeight };
}
const crop = computed(() => {
  const single = /^[!$]*\$/.test(name.value);
  const width = dimensions.value.width / (single ? 3 : 12);
  const height = dimensions.value.height / (single ? 4 : 8);
  const safeIndex = single ? 0 : Math.min(7, Math.max(0, index.value));
  const scale = Math.min(1, props.size / width, props.size / height);
  return { width: `${width * scale}px`, height: `${height * scale}px`, backgroundImage: `url("${url.value}")`, backgroundSize: `${dimensions.value.width * scale}px ${dimensions.value.height * scale}px`, backgroundPosition: `${-(safeIndex % 4 * 3 + 1) * width * scale}px ${-Math.floor(safeIndex / 4) * 4 * height * scale}px` };
});
</script>
<template>
  <span
    v-if="url && dimensions.width"
    class="event-character"
    :style="crop"
    aria-hidden="true"
  />
  <span
    v-else
    :title="error"
    aria-hidden="true"
  >⚡</span>
  <img
    v-if="url"
    :src="url"
    class="sheet-loader"
    alt=""
    @load="loaded"
    @error="url = ''"
  >
</template>
<style scoped>
.event-character { display: block; image-rendering: pixelated; flex: none; }
.sheet-loader { display: none; }
</style>
