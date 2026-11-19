<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { buildTilesetImageIndex, resolveTilesetSheetUrls } from '../../tilesetResolver';
import { drawRmvaTile } from '../../rmvaAutotile';
const props=defineProps<{field:FieldSchema;modelValue:unknown}>();
const emit=defineEmits<{(event:'update:modelValue',value:unknown):void}>();
const row=inject(ROW_CONTEXT_KEY,null);
const store=useProjectStore();
const chinese=computed(()=>i18n.global.locale.value==='zh-CN');
const label=(en:string,zh:string)=>chinese.value?zh:en;
const sheet=ref(5),selected=ref(0);
const canvas=ref<HTMLCanvasElement|null>(null);
const names=['A1','A2','A3','A4','A5','B','C','D','E'];
const flags=computed(()=>props.modelValue&&typeof props.modelValue==='object'&&!Array.isArray(props.modelValue)?props.modelValue as Record<string,unknown>:null);
const data=computed(()=>Array.isArray(flags.value?.data)?flags.value.data:[]);
const current=computed(()=>typeof data.value[selected.value]==='number'?data.value[selected.value] as number:0);
const tiles=computed(()=>{
  const slot=sheet.value;
  if(slot<4){const starts=[2048,2816,4352,5888],counts=[16,32,32,48];return Array.from({length:counts[slot]},(_,i)=>starts[slot]+i*48);}
  if(slot===4)return Array.from({length:128},(_,i)=>1536+i);
  return Array.from({length:256},(_,i)=>(slot-5)*256+i);
});
const overlay=computed(()=>({left:`${(tiles.value.indexOf(selected.value)%8)*32}px`,top:`${Math.floor(tiles.value.indexOf(selected.value)/8)*32}px`}));
const directions=[[1,'Down','下'],[2,'Left','左'],[4,'Right','右'],[8,'Up','上']] as const;
const attributes=[[0x20,'Ladder','梯子'],[0x40,'Bush','草丛'],[0x80,'Counter','柜台'],[0x100,'Damage floor','伤害地形']] as const;
function write(value:number):void{
  if(!flags.value||selected.value>=data.value.length)return;
  const next=data.value.slice();next[selected.value]=value;
  emit('update:modelValue',{...flags.value,data:next});
}
function toggle(bit:number):void{write(current.value^bit);}
function passage(event:Event):void{if(event.target instanceof HTMLSelectElement){const mode=event.target.value;write((current.value&~0x1f)|(mode==='star'?0x10:mode==='blocked'?0xf:0));}}
function terrain(event:Event):void{if(event.target instanceof HTMLInputElement)write((current.value&~0xf000)|(Math.max(0,Math.min(15,Math.round(Number(event.target.value))))<<12));}
function pick(event:MouseEvent):void{const rect=canvas.value?.getBoundingClientRect();if(!rect)return;const index=Math.floor((event.clientY-rect.top)/32)*8+Math.floor((event.clientX-rect.left)/32);if(tiles.value[index]!==undefined)selected.value=tiles.value[index];}
let generation=0;
watch([canvas,sheet,()=>row?.row.value.tilesetNames,()=>store.project.rtpPath],async()=>{
  const target=canvas.value;if(!target)return;const token=++generation;
  selected.value=tiles.value[0];target.width=256;target.height=Math.ceil(tiles.value.length/8)*32;
  const context=target.getContext('2d');if(!context)return;context.clearRect(0,0,target.width,target.height);
  const index=await buildTilesetImageIndex(store.project.assetConfig.tilesetsDir,store.project.rtpPath);
  const source=row?.row.value.tilesetNames;
  const urls=resolveTilesetSheetUrls(Array.isArray(source)?source:[],index);
  const images=await Promise.all(urls.map(url=>new Promise<HTMLImageElement|null>(resolve=>{if(!url){resolve(null);return;}const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>resolve(null);image.src=url;})));
  if(token!==generation)return;
  tiles.value.forEach((id,i)=>drawRmvaTile(context,images.map(image=>image??undefined),id,(i%8)*32,Math.floor(i/8)*32));
},{immediate:true});
</script>
<template>
  <div class="tileset-flags">
    <nav :aria-label="label('Tileset sheets','图块图像')">
      <button
        v-for="(name,index) in names"
        :key="name"
        type="button"
        :aria-pressed="sheet===index"
        @click="sheet=index"
      >
        {{ name }}
      </button>
    </nav>
    <div class="flags-layout">
      <div class="tile-scroll">
        <div class="tile-canvas">
          <canvas
            ref="canvas"
            :aria-label="label('Select tile','选择图块')"
            @click="pick"
          /><span
            v-if="tiles.includes(selected)"
            class="selected-tile"
            :style="overlay"
          />
        </div>
      </div>
      <section>
        <strong>{{ label('Tile','图块') }} #{{ selected }}</strong>
        <label>{{ label('Passage','通行') }}<select
          :value="current&0x10?'star':(current&0xf)===0xf?'blocked':'pass'"
          @change="passage"
        ><option value="pass">{{ label('Passable','允许通行') }}</option><option value="blocked">{{ label('Blocked','禁止通行') }}</option><option value="star">{{ label('Above characters','人物上层（星号）') }}</option></select></label>
        <fieldset>
          <legend>{{ label('Allowed directions','允许通行方向') }}</legend><label
            v-for="[bit,en,zh] in directions"
            :key="bit"
          ><input
            type="checkbox"
            :checked="!(current&bit)"
            @change="toggle(bit)"
          >{{ label(en,zh) }}</label>
        </fieldset>
        <label
          v-for="[bit,en,zh] in attributes"
          :key="bit"
        ><input
          type="checkbox"
          :checked="!!(current&bit)"
          @change="toggle(bit)"
        >{{ label(en,zh) }}</label>
        <label>{{ label('Terrain tag','地形标记') }}<input
          type="number"
          min="0"
          max="15"
          :value="(current>>12)&15"
          @change="terrain"
        ></label>
        <small>{{ label('Only this tile changes; other flags and dimensions are preserved.','只修改当前图块，其他标记与数组尺寸保持不变。') }}</small>
      </section>
    </div>
  </div>
</template>
<style scoped>
.tileset-flags{grid-column:1/-1;min-width:0;}.tileset-flags nav{display:flex;gap:4px;margin-bottom:12px;}.tileset-flags button,select,input[type=number]{border:1px solid var(--medot-border, #30363d);border-radius: var(--ui-radius, 0px);background:var(--medot-canvas, #0d1117);color:var(--medot-text, #c9d1d9);padding:6px;}.tileset-flags button[aria-pressed=true]{border-color:var(--medot-accent, #58a6ff);color:var(--medot-accent-bright, #79c0ff);}.flags-layout{display:flex;gap:20px;flex-wrap:wrap;}.tile-scroll{max-height:520px;overflow:auto;flex:0 0 272px;}.tile-canvas{position:relative;width:256px;}.tile-canvas canvas{display:block;cursor:pointer;image-rendering:pixelated;}.selected-tile{position:absolute;width:32px;height:32px;box-sizing:border-box;border:2px solid var(--medot-accent, #58a6ff);pointer-events:none;}.flags-layout section{flex:1;min-width:220px;display:flex;flex-direction:column;gap:12px;}.flags-layout label{display:flex;align-items:center;gap:8px;}fieldset{border:1px solid var(--medot-border, #30363d);display:flex;gap:12px;flex-wrap:wrap;}small{color:var(--medot-muted, #8b949e);}
</style>
