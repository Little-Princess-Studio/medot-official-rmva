<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { ref, watch } from 'vue';
import { readDir } from '@tauri-apps/plugin-fs';
import { useProjectStore } from '@core/store/useProjectStore';
import { getFileUrl } from '@core/services/fsSystem';
import { joinPaths } from '@core/utils/path';
const props=defineProps<{ first: unknown; second: unknown }>();
const store=useProjectStore();
const urls=ref<string[]>([]);
const error=ref('');
let generation=0;
watch(()=>[props.first,props.second,store.project.rtpPath],async()=>{
  const token=++generation;const next=['',''];error.value='';
  for(const [index,name]of [props.first,props.second].entries()){
    if(!name)continue;
    for(const root of [joinPaths(store.project.projectPath,'RMProject'),store.project.rtpPath]){
      if(!root)continue;
      try {const directory=joinPaths(root,`Graphics/Battlebacks${index+1}`);const file=(await readDir(directory)).find(file=>file.isFile&&file.name.replace(/\.[^.]+$/,'')===name);if(file){next[index]=getFileUrl(joinPaths(directory,file.name));break;}}
      catch(cause){if(!(cause instanceof Error))throw cause;if(token===generation)error.value=cause.message;}
    }
  }
  if(token===generation)urls.value=next;
},{immediate:true});
</script>
<template>
  <figure class="battleback-preview">
    <div>
      <img
        v-for="(url,index) in urls"
        v-show="url"
        :key="index"
        :src="url || undefined"
        :alt="`Battleback ${index+1}`"
      >
    </div>
    <figcaption>{{ localized('Combined battleback preview', '战斗背景组合预览') }}</figcaption>
    <p v-if="!urls.some(Boolean) && error">
      {{ error }}
    </p>
  </figure>
</template>
<style scoped>
figure { margin:0 auto; width:min(100%,544px); }
figure div { position:relative;aspect-ratio:544/416;background:var(--medot-canvas, #0d1117);overflow:hidden;border:1px solid var(--medot-border-strong, #484f58); }
img { position:absolute;width:100%;height:100%;object-fit:cover;inset:0;image-rendering:pixelated; }
figcaption { padding:8px;color:var(--medot-muted, #8b949e);font-size:12px; }
</style>
