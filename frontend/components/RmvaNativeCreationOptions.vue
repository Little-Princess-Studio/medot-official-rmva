<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { open } from '@tauri-apps/plugin-dialog';
import { i18n } from '@core/i18n';
import { readRmvaNativeRuntime } from '../templateBridge';

const props = defineProps<{ installationPath: string | null }>();
const emit = defineEmits<{ change: [options: Readonly<Record<string, unknown>>, ready: boolean] }>();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const enabled = ref(true);
const executable = ref('');
const detectedSource = ref('');
const error = ref('');
const busy = ref(false);
const ready = ref(false);
let sequence = 0;
let alive = true;
onBeforeUnmount(() => { alive = false; sequence += 1; });

function publish(): void {
  emit('change', { nativeRuntime: enabled.value, nativeExecutablePath: executable.value || undefined }, !enabled.value || ready.value);
}

async function detect(): Promise<void> {
  const token = ++sequence;
  ready.value = false;
  detectedSource.value = '';
  error.value = '';
  busy.value = enabled.value && props.installationPath !== null;
  publish();
  if (!busy.value || props.installationPath === null) return;
  try {
    const result = await readRmvaNativeRuntime(props.installationPath, executable.value || undefined);
    if (!alive || token !== sequence) return;
    detectedSource.value = result.executableSource;
    ready.value = true;
  } catch (failure: unknown) {
    if (!alive || token !== sequence) return;
    error.value = failure instanceof Error ? failure.message : String(failure);
  } finally {
    if (alive && token === sequence) {
      busy.value = false;
      publish();
    }
  }
}

function edit(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  sequence += 1;
  executable.value = event.target.value.trim();
  ready.value = false;
  detectedSource.value = '';
  busy.value = false;
  publish();
}

async function browse(): Promise<void> {
  const selected = await open({ multiple: false, filters: [{ name: 'VX Ace Game', extensions: ['exe'] }] });
  if (!alive || typeof selected !== 'string') return;
  executable.value = selected;
  await detect();
}

watch(() => props.installationPath, () => { executable.value = ''; void detect(); }, { immediate: true });
watch(enabled, () => { void detect(); });
</script>

<template>
  <div class="native-creation">
    <label class="native-creation__toggle">
      <input
        v-model="enabled"
        type="checkbox"
      >
      {{ chinese ? '配置 RPG Maker VX Ace 原生运行' : 'Configure native RPG Maker VX Ace runtime' }}
    </label>
    <template v-if="enabled">
      <div class="native-creation__actions">
        <label for="rmva-native-executable">{{ chinese ? '游戏运行程序（Game.exe）' : 'Game runtime (Game.exe)' }}</label>
        <button
          type="button"
          :disabled="busy || !installationPath"
          @click="browse"
        >
          {{ chinese ? '浏览…' : 'Browse…' }}
        </button>
      </div>
      <input
        id="rmva-native-executable"
        :value="executable"
        :placeholder="detectedSource || (chinese ? '自动从安装目录取得；也可指定完整游戏的 Game.exe' : 'Read from installation, or select Game.exe from a complete game')"
        :disabled="!installationPath"
        spellcheck="false"
        @input="edit"
        @change="detect"
      >
      <p role="status">
        {{ busy ? (chinese ? '正在读取原生运行资源…' : 'Reading native runtime…') : error || detectedSource }}
      </p>
      <p>{{ chinese ? '创建时将运行程序和 RGSS DLL 放入当前工程，无需创建后再次配置。仅产出数据时可取消勾选。' : 'Creation places the executable and RGSS DLL in this project. Uncheck for data-only creation.' }}</p>
    </template>
  </div>
</template>

<style scoped>
.native-creation { display: grid; gap: 8px; color: var(--text-secondary, var(--medot-text, #c9d1d9)); font-size: 13px; }
.native-creation__toggle, .native-creation__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.native-creation__actions { justify-content: space-between; }
.native-creation input:not([type="checkbox"]) { width: 100%; min-width: 0; box-sizing: border-box; padding: 10px; color: inherit; background: var(--bg-primary, var(--medot-canvas, #0d1117)); border: 1px solid var(--border-color, var(--medot-border, #30363d)); border-radius: var(--ui-radius, 0px); }
.native-creation button { padding: 8px 12px; color: inherit; background: var(--bg-tertiary, var(--medot-raised, #21262d)); border: 1px solid var(--border-color, var(--medot-border, #30363d)); border-radius: var(--ui-radius, 0px); cursor: pointer; }
.native-creation button:disabled { opacity: 0.5; cursor: default; }
.native-creation p { margin: 0; font-size: 12px; overflow-wrap: anywhere; }
.native-creation input:focus-visible, .native-creation button:focus-visible { outline: 2px solid var(--accent-color, var(--medot-accent, #58a6ff)); outline-offset: 2px; }
</style>
