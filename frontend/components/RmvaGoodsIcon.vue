<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { ref, watch } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { graphicPathToUrl, iconSetCandidatePaths, ICON_COLUMNS, ICON_SIZE } from '../graphicResolver';

const props = defineProps<{ index: number }>();
const store = useProjectStore();
const canvas = ref<HTMLCanvasElement | null>(null);
const image = ref<HTMLImageElement | null>(null);
const failed = ref(false);
let generation = 0;

function draw(): void {
  const target = canvas.value;
  if (!target) return;
  const context = target.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, target.width, target.height);
  const index = Number.isFinite(props.index) && props.index > 0 ? Math.floor(props.index) : 0;
  if (index === 0) {
    context.strokeStyle = '#30363d';
    context.setLineDash([3, 3]);
    context.strokeRect(3, 3, target.width - 6, target.height - 6);
    context.setLineDash([]);
    return;
  }
  const source = image.value;
  if (!source) return;
  const column = index % ICON_COLUMNS;
  const row = Math.floor(index / ICON_COLUMNS);
  context.imageSmoothingEnabled = false;
  context.drawImage(source, column * ICON_SIZE, row * ICON_SIZE, ICON_SIZE, ICON_SIZE, 0, 0, target.width, target.height);
}

watch([() => props.index, canvas], draw, { immediate: true, flush: 'post' });

watch(() => [store.project.assetConfig.tilesetsDir, store.project.rtpPath], async () => {
  const token = ++generation;
  image.value = null;
  failed.value = false;
  for (const path of iconSetCandidatePaths(store.project.assetConfig.tilesetsDir, store.project.rtpPath)) {
    const loaded = await new Promise<HTMLImageElement | null>(resolve => {
      const candidate = new Image();
      candidate.onload = () => resolve(candidate);
      candidate.onerror = () => resolve(null);
      candidate.src = graphicPathToUrl(path);
    });
    if (token !== generation) return;
    if (loaded) {
      image.value = loaded;
      draw();
      return;
    }
  }
  if (token !== generation) return;
  failed.value = true;
}, { immediate: true });
</script>

<template>
  <canvas
    ref="canvas"
    class="goods-icon"
    width="24"
    height="24"
    :title="failed ? localized('IconSet not found', '未找到图标集') : `#${index}`"
  />
</template>

<style scoped>
.goods-icon { display: block; width: 24px; height: 24px; image-rendering: pixelated; }
</style>
