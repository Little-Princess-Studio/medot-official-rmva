<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { computed, ref, watch } from 'vue';
import { readDir } from '@tauri-apps/plugin-fs';
import { useProjectStore } from '@core/store/useProjectStore';
import { getFileUrl } from '@core/services/fsSystem';
import { joinPaths } from '@core/utils/path';
import type { CommandField } from '../database/commandEditing/types';

const props = defineProps<{ field: Extract<CommandField, { kind: 'resource' }>; modelValue: unknown; indexValue?: unknown; frontPreview?: boolean; inline?: boolean; volume?: number; pitch?: number }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void; (event: 'update:index', value: number): void; (event: 'select-cell', value: number): void }>();
function selectCell(index: number): void { emit('update:index',index);emit('select-cell',index); }
const store = useProjectStore();
const files = ref<{ name: string; path: string }[]>([]);
const error = ref('');
const dialog = ref<HTMLDialogElement | null>(null);
const dialogOpen = ref(false);
const draftName = ref('');
const draftIndex = ref(0);
const search = ref('');
const player = ref<HTMLAudioElement | null>(null);
watch([player,()=>props.volume,()=>props.pitch],()=>{if(player.value){player.value.volume=(props.volume??100)/100;player.value.preservesPitch=false;player.value.playbackRate=(props.pitch??100)/100;}},{flush:'post'});
const filtered = computed(() => files.value.filter(file => file.name.toLowerCase().includes(search.value.toLowerCase())));
function open(): void { draftName.value = String(props.modelValue ?? ''); draftIndex.value = Number(props.indexValue ?? 0); dialogOpen.value = true; dialog.value?.showModal(); }
function stopMedia(): void { for(const player of dialog.value?.querySelectorAll('audio,video') ?? [])if(player instanceof HTMLMediaElement)player.pause(); }
function apply(): void { emit('update:modelValue',draftName.value); if(props.field.indexParameter !== undefined) emit('update:index',draftIndex.value); dialog.value?.close(); }
function selectFile(name: string): void { emit('update:modelValue',name); if(props.field.indexParameter !== undefined) emit('update:index',0); }
let generation = 0;
watch(() => [props.field.directory, store.project.projectPath, store.project.rtpPath, store.resourceVersion, props.inline, dialogOpen.value], async () => {
  const token = ++generation;
  if (props.field.preview === 'audio' && !props.inline) return;
  const next = new Map<string, string>();
  for (const root of [joinPaths(store.project.projectPath, 'RMProject'), store.project.rtpPath]) {
    if (!root) continue;
    try {
      const directory = joinPaths(root, props.field.directory);
      for (const entry of await readDir(directory)) {
        if (!entry.isFile || !/\.(png|jpg|jpeg|webp|ogg|wav|mp3|m4a|mid|mp4|webm|ogv)$/i.test(entry.name)) continue;
        const name = entry.name.replace(/\.[^.]+$/, '');
        if (!next.has(name)) next.set(name, joinPaths(directory, entry.name));
      }
    } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
  }
  if (token !== generation) return;
  files.value = [...next].map(([name, path]) => ({ name, path }));
}, { immediate: true });
const selected = computed(() => files.value.find(file => file.name === props.modelValue));
const url = computed(() => selected.value ? getFileUrl(selected.value.path) : '');
const selectableImage = computed(() => props.field.indexParameter !== undefined && ['face','character'].includes(props.field.preview));
const singleCharacter = computed(() => props.field.preview === 'character' && String(props.modelValue).startsWith('$'));
const imageCells = computed(() => singleCharacter.value ? 1 : 8);
const imageSize = ref({ width: 0, height: 0 });
function imageLoaded(event: Event): void {
  if (event.target instanceof HTMLImageElement) imageSize.value = { width: event.target.naturalWidth, height: event.target.naturalHeight };
}
const frontStyle = computed(() => {
  const face = props.field.preview === 'face';
  const columns = face ? 4 : singleCharacter.value ? 3 : 12;
  const rows = face ? 2 : singleCharacter.value ? 4 : 8;
  const index = singleCharacter.value ? 0 : Number(props.indexValue ?? 0);
  const width = imageSize.value.width / columns;
  const height = imageSize.value.height / rows;
  const scale = face ? 1 : 2;
  return { width: `${width * scale}px`, height: `${height * scale}px`, backgroundImage: `url("${url.value}")`, backgroundSize: `${imageSize.value.width * scale}px ${imageSize.value.height * scale}px`, backgroundPosition: `${-(face ? index % 4 : index % 4 * 3 + 1) * width * scale}px ${-Math.floor(index / 4) * (face ? 1 : 4) * height * scale}px` };
});
function change(event: Event): void {
  if (event.target instanceof HTMLSelectElement) emit('update:modelValue', event.target.value);
}
function imageClick(event: MouseEvent): void {
  if (!(event.currentTarget instanceof HTMLImageElement) || !['face', 'character'].includes(props.field.preview)) return;
  if (props.field.preview === 'character' && String(props.modelValue).startsWith('$')) { emit('update:index', 0); return; }
  const bounds = event.currentTarget.getBoundingClientRect();
  const columns = props.field.preview === 'face' ? 4 : 4;
  const index = Math.min(7, Math.floor((event.clientY - bounds.top) / bounds.height * 2) * columns + Math.floor((event.clientX - bounds.left) / bounds.width * columns));
  emit('update:index', index);
}
</script>

<template>
  <div class="command-resource">
    <template v-if="!inline && !frontPreview">
      <button
        type="button"
        class="resource-trigger"
        @click="open"
      >
        <RmvaCommandResource
          v-if="selectableImage"
          :field="field"
          :model-value="modelValue"
          :index-value="indexValue"
          front-preview
        />
        <img
          v-else-if="url && field.preview === 'image'"
          :src="url"
          :alt="String(modelValue)"
          class="resource-thumbnail"
        >
        <span>{{ selectableImage ? '' : modelValue || localized('None', '无') }} · {{ localized('Select', '选择') }}</span>
      </button>
      <dialog
        ref="dialog"
        class="resource-dialog"
        :aria-label="field.label"
        @close="stopMedia(); dialogOpen = false"
      >
        <header>
          <strong>{{ field.label }}</strong><button
            type="button"
            @click="dialog?.close()"
          >
            {{ localized('Close', '关闭') }}
          </button>
        </header>
        <div class="resource-dialog__body">
          <RmvaCommandResource
            v-if="dialogOpen"
            :field="field"
            :model-value="draftName"
            :index-value="draftIndex"
            :volume="volume"
            :pitch="pitch"
            inline
            @update:model-value="draftName=$event; draftIndex=0"
            @update:index="draftIndex=$event"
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
    <template v-else-if="frontPreview">
      <img
        v-if="url"
        :src="url"
        alt=""
        hidden
        @load="imageLoaded"
      >
      <div
        v-if="url"
        class="character-front"
        :style="frontStyle"
        role="img"
        :aria-label="String(modelValue)"
      />
      <span>{{ modelValue || localized('None', '无') }}</span>
    </template>
    <template v-else>
      <span v-if="modelValue && !selected">{{ localized('Missing', '未找到') }}：{{ modelValue }}</span>
      <input
        v-model="search"
        type="search"
        :aria-label="localized('Search resources', '搜索资源')"
        :placeholder="localized('Search resources', '搜索资源')"
      >
      <div
        v-if="['image','face','character'].includes(field.preview)"
        class="resource-grid"
      >
        <button
          type="button"
          :aria-pressed="!modelValue"
          @click="selectFile('')"
        >
          {{ localized('None', '无') }}
        </button>
        <button
          v-for="file in filtered"
          :key="file.name"
          type="button"
          :aria-pressed="modelValue === file.name"
          @click="selectFile(file.name)"
        >
          <img
            :src="getFileUrl(file.path)"
            :alt="file.name"
            loading="lazy"
          ><span>{{ file.name }}</span>
        </button>
      </div>
      <select
        v-else
        :value="String(modelValue ?? '')"
        :aria-label="localized('Resource', '资源')"
        @change="change"
      >
        <option value="">
          {{ localized('None', '无') }}
        </option>
        <option
          v-if="modelValue && !selected"
          :value="String(modelValue)"
        >
          {{ localized('Missing', '未找到') }}：{{ modelValue }}
        </option>
        <option
          v-for="file in filtered"
          :key="file.name"
          :value="file.name"
        >
          {{ file.name }}
        </option>
      </select>
      <div
        v-if="url && ['image', 'face', 'character'].includes(field.preview)"
        class="command-resource__image"
      >
        <img
          :src="url"
          :alt="String(modelValue)"
          @click="imageClick"
        >
        <div
          v-if="selectableImage"
          class="command-resource__cells"
          :class="{ 'command-resource__cells--single': singleCharacter }"
        >
          <button
            v-for="cell in imageCells"
            :key="cell"
            type="button"
            :aria-label="`${localized('Select', '选择')} ${cell - 1}`"
            :aria-pressed="Number(indexValue) === cell - 1"
            :class="{ 'command-resource__cell--selected': Number(indexValue) === cell - 1 }"
            @click="selectCell(cell - 1)"
          />
        </div>
      </div>
      <audio
        v-else-if="url && field.preview === 'audio'"
        ref="player"
        :src="url"
        controls
      />
      <video
        v-else-if="url && field.preview === 'video'"
        :src="url"
        controls
      />
      <span v-if="field.indexParameter !== undefined">{{ localized('Index', '序号') }}：{{ indexValue }} · {{ localized('Click image', '点击图像选择') }}</span>
      <span v-if="!files.length && error">{{ error }}</span>
    </template>
  </div>
</template>

<style scoped>
.command-resource { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.resource-trigger { display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;width:100%;padding:12px; }
.resource-thumbnail { max-width:180px;max-height:110px;object-fit:contain; }
.resource-dialog { width:min(1000px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;background:var(--medot-surface, #161b22);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px); }
.resource-dialog[open] { display:flex;flex-direction:column; }
.resource-dialog::backdrop { background:rgba(0,0,0,.7); }
header,footer { display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;flex:none; }
footer { justify-content:flex-end; }
.resource-dialog__body { padding:16px;overflow:auto;min-height:0; }
.resource-grid { display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;max-height:280px;overflow:auto; }
.resource-grid button { display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0; }
.resource-grid img { height:80px;object-fit:contain; }
.resource-grid span { overflow-wrap:anywhere; }
button,input { font:inherit;padding:8px;background:var(--medot-canvas, #0d1117);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px);cursor:pointer; }
button[aria-pressed='true'] { border-color:var(--medot-accent, #58a6ff);box-shadow:inset 0 0 0 1px var(--medot-accent, #58a6ff); }
.character-front { image-rendering: pixelated; align-self: center; background-repeat: no-repeat; }
img[hidden] { display: none; }
select { min-height: 30px; padding: 5px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
.command-resource__image { position: relative; width: 100%; }
img, video { display: block; width: 100%; height: auto; image-rendering: pixelated; }
.command-resource__cells { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); grid-template-rows: repeat(2,minmax(0,1fr)); }
.command-resource__cells--single { grid-template-columns: 1fr; grid-template-rows: 1fr; }
.command-resource__cells button { padding: 0; border: 2px solid transparent; background: transparent; cursor: pointer; min-width: 0; min-height: 0; }
.command-resource__cells button:hover { background: rgb(var(--medot-accent-rgb, 88 166 255) / .12); }
.command-resource__cells .command-resource__cell--selected { border-color: var(--medot-accent, #58a6ff); box-shadow: inset 0 0 0 1px var(--medot-canvas, #0d1117); }
audio { max-width: 100%; }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
</style>
