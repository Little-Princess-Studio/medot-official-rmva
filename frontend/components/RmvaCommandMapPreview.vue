<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { computed, ref, watch } from 'vue';
import { useProjectStore, type MapEvent } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { buildTilesetImageIndex, resolveTilesetSheetUrls } from '../tilesetResolver';
import { drawRmvaTile, globalIdToRmvaTileId } from '../rmvaAutotile';

const props = defineProps<{ mapKey?: string | null; selectedEventId?: string | null; showEvents?: boolean; label?: string }>();
const emit = defineEmits<{ (event: 'select-event', eventId: string): void }>();
const store = useProjectStore();
const database = useDatabaseStore();
const canvas = ref<HTMLCanvasElement | null>(null);
const map = computed(() => props.mapKey ? store.project.maps[props.mapKey] : undefined);
const width = computed(() => Math.max(1, Number(map.value?.width) || 1));
const height = computed(() => Math.max(1, Number(map.value?.height) || 1));
const events = computed<MapEvent[]>(() => {
  if (!props.showEvents) return [];
  const source = map.value?.events;
  if (!source || typeof source !== 'object') return [];
  return Object.values(source).filter(event => Boolean(event) && typeof event === 'object');
});
let version = 0;
watch([map, canvas, () => store.resourceVersion, () => store.project.assetConfig.tilesetsDir, () => store.project.rtpPath], async () => {
  const target = canvas.value;
  if (!target) return;
  const token = ++version;
  const current = map.value;
  if (!current) { target.width = 1; target.height = 1; return; }
  const names = database.getRow('tilesets', String(current.tilesetId ?? 1))?.tilesetNames;
  const index = await buildTilesetImageIndex(store.project.assetConfig.tilesetsDir, store.project.rtpPath);
  const urls = resolveTilesetSheetUrls(Array.isArray(names) ? names : [], index);
  const sheets = await Promise.all(urls.map(url => !url ? undefined : new Promise<HTMLImageElement | undefined>(resolve => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(undefined); image.src = url; })));
  if (token !== version) return;
  target.width = width.value * 32;
  target.height = height.value * 32;
  const context = target.getContext('2d');
  if (!context) return;
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, target.width, target.height);
  const layers = Array.isArray(current.layers) ? current.layers.filter(layer => layer.name !== 'shadow') : [];
  for (const layer of layers) {
    for (let y = 0; y < height.value; y++) for (let x = 0; x < width.value; x++) {
      drawRmvaTile(context, sheets, globalIdToRmvaTileId(layer.data?.[y]?.[x] ?? 0), x * 32, y * 32, 0);
    }
  }
}, { immediate: true });
function markerStyle(event: MapEvent): Record<string, string> {
  const x = Math.min(width.value - 1, Math.max(0, Math.floor(Number(event.x) || 0)));
  const y = Math.min(height.value - 1, Math.max(0, Math.floor(Number(event.y) || 0)));
  return { left: `${x / width.value * 100}%`, top: `${y / height.value * 100}%`, width: `${100 / width.value}%`, height: `${100 / height.value}%` };
}
</script>

<template>
  <div
    class="map-preview"
    role="group"
    :aria-label="label ?? localized('Map preview', '地图预览')"
  >
    <div
      v-if="map"
      class="map-preview__stage"
    >
      <canvas
        ref="canvas"
        class="map-preview__canvas"
      />
      <button
        v-for="event in events"
        :key="event.eventId"
        type="button"
        class="map-preview__marker"
        :class="{ 'map-preview__marker--selected': selectedEventId === event.eventId }"
        :style="markerStyle(event)"
        :title="`${localized('Event', '事件')} ${event.eventId}`"
        :aria-label="`${localized('Event', '事件')} ${event.eventId}`"
        :aria-pressed="selectedEventId === event.eventId"
        @click.stop="emit('select-event', event.eventId)"
      >
        <span class="map-preview__dot" />
      </button>
    </div>
    <p
      v-else
      class="map-preview__empty"
    >
      {{ localized('No map', '无地图') }}
    </p>
  </div>
</template>

<style scoped>
.map-preview { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.map-preview__stage { position: relative; width: 100%; max-width: 960px; margin: 0 auto; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); }
.map-preview__canvas { display: block; width: 100%; height: auto; image-rendering: pixelated; }
.map-preview__marker { position: absolute; display: flex; align-items: center; justify-content: center; padding: 0; margin: 0; background: transparent; border: 0; cursor: pointer; }
.map-preview__marker:hover { background: rgba(240, 180, 41, .18); }
.map-preview__marker--selected { background: rgb(var(--medot-accent-rgb, 88 166 255) / .28); outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: -2px; z-index: 2; }
.map-preview__dot { width: 45%; aspect-ratio: 1; min-width: 6px; max-width: 14px; border-radius: 50%; background: #f0b429; border: 1px solid var(--medot-canvas, #0d1117); box-shadow: 0 0 0 1px rgba(240, 180, 41, .6); }
.map-preview__marker--selected .map-preview__dot { background: var(--medot-accent, #58a6ff); box-shadow: 0 0 0 2px var(--medot-canvas, #0d1117); }
.map-preview__empty { margin: 0; color: var(--medot-muted, #8b949e); }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
</style>
