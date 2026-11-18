<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { ref, watch } from 'vue';
import { useRmvaSheets } from '../useRmvaSheets';
import { drawRmvaTile } from '../rmvaAutotile';
const props = defineProps<{ modelValue: number }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: number): void }>();
const { sheetImages, generation } = useRmvaSheets();
const sheet = ref(Math.min(3,Math.floor(props.modelValue / 256)));
const canvas = ref<HTMLCanvasElement | null>(null);
watch([canvas,sheet,generation,() => props.modelValue], () => {
  const target = canvas.value; const context = target?.getContext('2d'); if (!target || !context) return;
  target.width = 512; target.height = 512; context.imageSmoothingEnabled = false;
  for(let index=0;index<256;index++) drawRmvaTile(context,sheetImages.value,sheet.value*256+index,index%16*32,Math.floor(index/16)*32,0);
  if(Math.floor(props.modelValue/256)===sheet.value) { const index=props.modelValue%256; context.strokeStyle='#58a6ff';context.lineWidth=3;context.strokeRect(index%16*32+1,Math.floor(index/16)*32+1,30,30); }
}, { immediate:true });
function select(event: MouseEvent): void { const bounds=canvas.value?.getBoundingClientRect();if(!bounds)return;const x=Math.min(15,Math.floor((event.clientX-bounds.left)/bounds.width*16));const y=Math.min(15,Math.floor((event.clientY-bounds.top)/bounds.height*16));const id=sheet.value*256+y*16+x;if(id>0)emit('update:modelValue',id); }
</script>
<template>
  <div class="event-tile-picker">
    <nav>
      <button
        v-for="(name,index) in ['B','C','D','E']"
        :key="name"
        type="button"
        :aria-pressed="sheet===index"
        @click="sheet=index"
      >
        {{ name }}
      </button>
    </nav>
    <canvas
      ref="canvas"
      :aria-label="localized('Select event tile', '选择事件图块')"
      @click="select"
    />
  </div>
</template>
<style scoped>
nav { display:flex;gap:4px;margin-bottom:8px; }
button { padding:5px 12px;background:var(--medot-canvas, #0d1117);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);cursor:pointer; }
button[aria-pressed='true'] { border-color:var(--medot-accent, #58a6ff); }
canvas { width:100%;height:auto;image-rendering:pixelated;background:var(--medot-canvas, #0d1117);cursor:crosshair; }
</style>
