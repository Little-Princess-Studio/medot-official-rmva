<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { buildTilesetImageIndex, resolveTilesetSheetUrls } from '../tilesetResolver';
import { drawRmvaTile, globalIdToRmvaTileId } from '../rmvaAutotile';
import { i18n } from '@core/i18n';
const props = defineProps<{ mapId?: number; x: number; y: number }>();
const emit = defineEmits<{ (event: 'select', x: number, y: number): void }>();
const store = useProjectStore();
const database = useDatabaseStore();
const canvas = ref<HTMLCanvasElement | null>(null);
const dialog = ref<HTMLDialogElement | null>(null);
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
function open(): void { dialog.value?.showModal(); }
function close(): void { dialog.value?.close(); }
const map = computed(() => props.mapId === undefined ? store.project.maps[store.currentMapId] : Object.values(store.project.maps).find(map => Number(map.formatData?.rmvaMapId) === props.mapId));
let version = 0;
watch([map, canvas, () => props.x, () => props.y], async () => {
  const current = map.value, target = canvas.value;
  if (!current || !target) return;
  const token = ++version;
  const names = database.getRow('tilesets', String(current.tilesetId ?? 1))?.tilesetNames;
  const index = await buildTilesetImageIndex(store.project.assetConfig.tilesetsDir, store.project.rtpPath);
  const urls = resolveTilesetSheetUrls(Array.isArray(names) ? names : [], index);
  const sheets = await Promise.all(urls.map(url => !url ? undefined : new Promise<HTMLImageElement | undefined>(resolve => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(undefined); image.src = url; })));
  if (token !== version) return;
  target.width = current.width * 32; target.height = current.height * 32;
  const context = target.getContext('2d'); if (!context) return;
  context.imageSmoothingEnabled = false;
  for (const layer of current.layers.filter(layer => layer.name !== 'shadow')) {
    for (let y = 0; y < current.height; y++) for (let x = 0; x < current.width; x++) drawRmvaTile(context, sheets, globalIdToRmvaTileId(layer.data[y]?.[x] ?? 0), x * 32, y * 32, 0);
  }
  context.strokeStyle = '#58a6ff'; context.lineWidth = 3; context.strokeRect(props.x * 32 + 1, props.y * 32 + 1, 30, 30);
}, { immediate: true });
function click(event: MouseEvent): void { if (!canvas.value || !map.value) return; const bounds = canvas.value.getBoundingClientRect(); emit('select', Math.min(map.value.width - 1, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * map.value.width))), Math.min(map.value.height - 1, Math.max(0, Math.floor((event.clientY - bounds.top) / bounds.height * map.value.height)))); close(); }
</script>

<template>
  <div
    v-if="map"
    class="command-location"
  >
    <button
      type="button"
      @click="open"
    >
      {{ chinese ? '在地图上选择位置' : 'Select position on map' }} · {{ map.name }} · ({{ x }}, {{ y }})
    </button>
    <dialog
      ref="dialog"
      class="location-dialog"
      :aria-label="chinese ? '选择移动位置' : 'Select destination'"
      @cancel.prevent="close"
    >
      <header>
        <strong>{{ map.name }} · {{ map.width }} × {{ map.height }} · ({{ x }}, {{ y }})</strong>
        <button
          type="button"
          @click="close"
        >
          {{ chinese ? '关闭' : 'Close' }}
        </button>
      </header>
      <p>{{ chinese ? '点击地图格子选择位置；关闭或 Esc 取消。' : 'Click a map tile to select. Close or press Esc to cancel.' }}</p>
      <div class="location-map">
        <canvas
          ref="canvas"
          :aria-label="chinese ? '点击选择目标位置' : 'Select destination'"
          @click="click"
        />
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.command-location { display: flex; flex-direction: column; gap: 6px; }
button { padding: 8px 12px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
.location-dialog { width: min(1200px, calc(100vw - 40px)); height: min(850px, calc(100dvh - 40px)); box-sizing: border-box; padding: 0; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); }
.location-dialog[open] { display: flex; flex-direction: column; }
.location-dialog::backdrop { background: rgba(0,0,0,.7); }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--medot-border, #30363d); flex: none; }
header strong { overflow-wrap: anywhere; }
p { padding: 0 16px; flex: none; }
.location-map { flex: 1; min-height: 0; overflow: auto; padding: 16px; background: var(--medot-canvas, #0d1117); }
canvas { display: block; cursor: crosshair; image-rendering: pixelated; border: 1px solid var(--medot-border-strong, #484f58); }
</style>
