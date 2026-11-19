<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { computed, ref, watch } from 'vue';
import type { CommandField } from '../database/commandEditing/types';
import RmvaCommandResource from './RmvaCommandResource.vue';

const props = defineProps<{ kind: 'tone' | 'color' | 'audio'; modelValue: unknown; directory?: string; inline?: boolean }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void }>();
const dialog = ref<HTMLDialogElement | null>(null);
const draft = ref<unknown>(null);
function open(): void { draft.value=JSON.parse(JSON.stringify(props.modelValue));dialog.value?.showModal(); }
function apply(): void { emit('update:modelValue',draft.value);dialog.value?.close(); }
function stopAudio(): void { for(const player of dialog.value?.querySelectorAll('audio') ?? [])player.pause(); }
const presets = computed(() => [{name:localized('Normal', '正常'),values:[0,0,0,0]},{name:localized('Night', '夜晚'),values:[-68,-68,0,68]},{name:localized('Sepia', '黄昏'),values:[34,-34,-68,68]},{name:localized('Monochrome', '黑白'),values:[0,0,0,255]}]);
function preset(values: number[]): void {
  const channels = ['red','green','blue','gray'];
  const ivars = typeof object.value.ivars === 'object' && object.value.ivars !== null;
  const changes = Object.fromEntries(channels.map((key,index)=>[ivars?`@${key}`:key,values[index]]));
  emit('update:modelValue',ivars?{...object.value,ivars:{...audio.value,...changes}}:{...object.value,...changes});
}
const preview = ref<HTMLCanvasElement | null>(null);
watch([preview,()=>props.kind,()=>props.modelValue],()=>{
  const context=preview.value?.getContext('2d');if(!context)return;
  context.fillStyle='#75b9ee';context.fillRect(0,0,640,240);context.fillStyle='#498343';context.fillRect(0,130,640,110);context.fillStyle='#c7854a';context.fillRect(260,70,100,100);context.fillStyle='#53352c';context.fillRect(295,110,30,60);
  const pixels=context.getImageData(0,0,640,240);const gray=channelValue('gray')/255;
  for(let i=0;i<pixels.data.length;i+=4){
    if(props.kind==='tone'){const luminance=pixels.data[i]*.299+pixels.data[i+1]*.587+pixels.data[i+2]*.114;for(let c=0;c<3;c++)pixels.data[i+c]=pixels.data[i+c]*(1-gray)+luminance*gray+channelValue(['red','green','blue'][c]);}
    else {const alpha=channelValue('alpha')/255;for(let c=0;c<3;c++)pixels.data[i+c]=pixels.data[i+c]*(1-alpha)+channelValue(['red','green','blue'][c])*alpha;}
  }
  context.putImageData(pixels,0,0);
},{deep:true,flush:'post'});
function white(): void { const graph=typeof object.value.ivars==='object'&&object.value.ivars!==null;const changes=Object.fromEntries(['red','green','blue'].map(key=>[graph?`@${key}`:key,255]));emit('update:modelValue',graph?{...object.value,ivars:{...audio.value,...changes}}:{...object.value,...changes}); }
const object = computed<Record<string, unknown>>(() => props.modelValue && typeof props.modelValue === 'object' ? Object.fromEntries(Object.entries(props.modelValue)) : {});
const audio = computed<Record<string, unknown>>(() => {
  const ivars = object.value.ivars;
  return ivars && typeof ivars === 'object' ? Object.fromEntries(Object.entries(ivars)) : object.value;
});
const channelValue = (key: string): number => Number(audio.value[`@${key}`] ?? audio.value[key] ?? (key === 'alpha' ? 255 : 0));
const channelName = (key: string): string => ({ red: localized('Red', '红'), green: localized('Green', '绿'), blue: localized('Blue', '蓝'), gray: localized('Gray', '灰度'), alpha: localized('Opacity', '不透明度') }[key] ?? key);
const channels = computed(() => props.kind === 'tone' ? ['red', 'green', 'blue', 'gray'] : ['red', 'green', 'blue', 'alpha']);
const swatch = computed(() => `rgba(${channelValue('red')},${channelValue('green')},${channelValue('blue')},${props.kind === 'color' ? channelValue('alpha') / 255 : 1})`);
const resource = computed<Extract<CommandField, { kind: 'resource' }>>(() => ({ kind: 'resource', index: 0, label: localized('Audio', '音频'), directory: props.directory ?? 'Audio/SE', preview: 'audio' }));
function set(key: string, value: unknown): void {
  if (typeof object.value.ivars === 'object' && object.value.ivars !== null || props.kind === 'audio') {
    const graph = typeof object.value.ivars === 'object' && object.value.ivars !== null;
    const fieldKey = graph ? `@${key}` : key;
    emit('update:modelValue', graph ? { ...object.value, ivars: { ...audio.value, [fieldKey]: value } } : { ...object.value, [fieldKey]: value });
  } else emit('update:modelValue', { ...object.value, [key]: value });
}
function channel(event: Event, key: string): void {
  if (event.target instanceof HTMLInputElement) set(key, Number(event.target.value));
}
</script>

<template>
  <div class="command-object">
    <template v-if="!inline">
      <button
        type="button"
        class="object-trigger"
        @click="open"
      >
        <template v-if="kind==='audio'">
          {{ audio['@name'] ?? audio.name ?? localized('None', '无') }} · {{ audio['@volume'] ?? audio.volume ?? 100 }}% · {{ audio['@pitch'] ?? audio.pitch ?? 100 }}%
        </template>
        <template v-else>
          <span
            class="command-object__swatch"
            :style="{background:swatch}"
          />{{ channels.map(key=>channelValue(key)).join(', ') }}
        </template>
        · {{ localized('Edit', '编辑') }}
      </button>
      <dialog
        ref="dialog"
        class="object-dialog"
        :aria-label="kind==='audio'?localized('Audio', '音频'):localized('Color and tone', '色调效果')"
        @close="stopAudio"
      >
        <header>
          <strong>{{ kind==='audio'?localized('Audio', '音频'):localized('Color and tone', '色调效果') }}</strong><button
            type="button"
            @click="dialog?.close()"
          >
            {{ localized('Close', '关闭') }}
          </button>
        </header>
        <div class="object-dialog__body">
          <RmvaCommandObject
            :kind="kind"
            :directory="directory"
            :model-value="draft"
            inline
            @update:model-value="draft=$event"
          />
        </div>
        <footer>
          <button
            type="button"
            @click="dialog?.close()"
          >
            {{ localized('Cancel', '取消') }}
          </button><button
            type="button"
            @click="apply"
          >
            {{ localized('Apply', '确定') }}
          </button>
        </footer>
      </dialog>
    </template>
    <template v-else-if="kind === 'audio'">
      <RmvaCommandResource
        :field="resource"
        :model-value="audio['@name'] ?? audio.name"
        :volume="Number(audio['@volume'] ?? audio.volume ?? 100)"
        :pitch="Number(audio['@pitch'] ?? audio.pitch ?? 100)"
        @update:model-value="set('name', $event)"
      />
      <label
        v-for="key in ['volume', 'pitch']"
        :key="key"
      >
        {{ key === 'volume' ? localized('Volume', '音量') : localized('Pitch', '音调') }}
        <input
          type="range"
          :min="key === 'volume' ? 0 : 50"
          :max="key === 'volume' ? 100 : 150"
          :value="Number(audio[`@${key}`] ?? audio[key] ?? 100)"
          @input="channel($event, key)"
        >
        {{ audio[`@${key}`] ?? audio[key] ?? 100 }}
      </label>
    </template>
    <template v-else>
      <canvas
        ref="preview"
        width="640"
        height="240"
        class="effect-preview"
        :aria-label="localized('Effect preview', '效果预览')"
      />
      <span>{{ localized('Preview sample', '示例效果预览') }}</span>
      <nav v-if="kind==='tone'">
        <button
          v-for="entry in presets"
          :key="entry.name"
          type="button"
          @click="preset(entry.values)"
        >
          {{ entry.name }}
        </button>
      </nav>
      <nav v-else>
        <button
          type="button"
          @click="white"
        >
          {{ localized('White', '白色') }}
        </button>
      </nav>
      <span
        class="command-object__swatch"
        :style="{ background: swatch }"
      />
      <label
        v-for="key in channels"
        :key="key"
      >
        {{ channelName(key) }}
        <input
          type="range"
          :min="kind === 'tone' && key !== 'gray' ? -255 : 0"
          max="255"
          :value="channelValue(key)"
          @input="channel($event, key)"
        >
        <input
          type="number"
          :min="kind === 'tone' && key !== 'gray' ? -255 : 0"
          max="255"
          :value="channelValue(key)"
          @input="channel($event, key)"
        >
      </label>
    </template>
  </div>
</template>

<style scoped>
.command-object { display: flex; flex-direction: column; gap: 8px; }
.object-trigger { display:flex;align-items:center;gap:12px;flex-wrap:wrap; }
.object-trigger .command-object__swatch { width:48px; }
.object-dialog { width:min(900px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;background:var(--medot-surface, #161b22);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px); }
.object-dialog[open] { display:flex;flex-direction:column; }
.object-dialog::backdrop { background:rgba(0,0,0,.7); }
header,footer { display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px;flex:none; }
footer { justify-content:flex-end; }
.object-dialog__body { padding:16px;min-height:0;overflow:auto; }
button { padding:8px 12px;font:inherit;background:var(--medot-canvas, #0d1117);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px);cursor:pointer; }
nav { display:flex;flex-wrap:wrap;gap:8px; }
.effect-preview { width:100%;height:auto;border-radius: var(--ui-radius, 0px); }
label { display: flex; align-items: center; gap: 8px; }
input[type='number'] { width: 70px; color: var(--medot-text-strong, #e6edf3); background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); padding: 5px; }
input[type='range'] { flex: 1; accent-color: var(--medot-accent, #58a6ff); }
.command-object__swatch { height: 28px; border: 1px solid var(--medot-border-strong, #484f58); }
</style>
