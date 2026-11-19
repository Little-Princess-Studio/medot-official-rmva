<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import { readDir } from '@tauri-apps/plugin-fs';
import { getFileUrl } from '@core/services/fsSystem';
import { joinPaths } from '@core/utils/path';

/**
 * RPG::System#@sounds — the fixed 24 RGSS system sound slots (cursor, OK,
 * cancel, buzzer, equip, save, load, battle start, escape, enemy attack/damage/
 * collapse, boss collapse 1-2, actor damage/collapse, recovery, miss, evasion,
 * magic evasion/reflection, shop, item use, skill use).
 *
 * Each slot is a plain `{ name, volume, pitch }` SE. The widget always renders
 * all 24 purposes, auditions a slot through the shared project/RTP Audio/SE
 * index, and emits a fixed-length array; object fields the editor does not
 * understand are preserved, and nothing is emitted on mount.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const localized = (en: string, zh: string): string => i18n.global.locale.value === 'zh-CN' ? zh : en;

const SLOT_COUNT = 24;
const PURPOSES: readonly { en: string; zh: string }[] = [
  { en: 'Cursor', zh: '光标移动' },
  { en: 'OK', zh: '确定' },
  { en: 'Cancel', zh: '取消' },
  { en: 'Buzzer', zh: '蜂鸣' },
  { en: 'Equip', zh: '装备' },
  { en: 'Save', zh: '存档' },
  { en: 'Load', zh: '读档' },
  { en: 'Battle Start', zh: '战斗开始' },
  { en: 'Escape', zh: '逃跑' },
  { en: 'Enemy Attack', zh: '敌人普通攻击' },
  { en: 'Enemy Damage', zh: '敌人受伤' },
  { en: 'Enemy Collapse', zh: '敌人消失' },
  { en: 'Boss Collapse 1', zh: 'Boss消失1' },
  { en: 'Boss Collapse 2', zh: 'Boss消失2' },
  { en: 'Actor Damage', zh: '我方受伤' },
  { en: 'Actor Collapse', zh: '我方战斗不能' },
  { en: 'Recovery', zh: '恢复' },
  { en: 'Miss', zh: '未命中' },
  { en: 'Evasion', zh: '攻击回避' },
  { en: 'Magic Evasion', zh: '魔法回避' },
  { en: 'Magic Reflection', zh: '魔法反射' },
  { en: 'Shop', zh: '商店' },
  { en: 'Item Use', zh: '道具使用' },
  { en: 'Skill Use', zh: '技能使用' }
];

interface SoundValue {
  name: string;
  volume: number;
  pitch: number;
  [key: string]: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toSound = (value: unknown): SoundValue => {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    name: typeof base.name === 'string' ? base.name : '',
    volume: typeof base.volume === 'number' ? base.volume : 100,
    pitch: typeof base.pitch === 'number' ? base.pitch : 100
  };
};

const items = computed<unknown[]>(() => Array.isArray(props.modelValue) ? props.modelValue : []);
const slots = computed<SoundValue[]>(() => Array.from({ length: SLOT_COUNT }, (_, index) => toSound(items.value[index])));

const files = ref<{ name: string; path: string }[]>([]);
const activeSlot = ref<number | null>(null);
const auditionError = ref('');
const player = ref<HTMLAudioElement | null>(null);
let generation = 0;

const projectAudioDir = computed<string>(() => {
  const projectPath = store.project.projectPath;
  return projectPath ? joinPaths(projectPath, 'RMProject', 'Audio', 'SE') : '';
});
const rtpAudioDir = computed<string>(() => store.project.rtpPath ? joinPaths(store.project.rtpPath, 'Audio', 'SE') : '');

const loadFiles = async (): Promise<void> => {
  const token = ++generation;
  const next = new Map<string, string>();
  for (const root of [projectAudioDir.value, rtpAudioDir.value]) {
    if (!root) continue;
    try {
      for (const entry of await readDir(root)) {
        if (!entry.isFile || !/\.(ogg|wav|mp3|m4a)$/i.test(entry.name)) continue;
        const name = entry.name.replace(/\.[^.]+$/, '');
        if (!next.has(name.toLowerCase())) next.set(name.toLowerCase(), joinPaths(root, entry.name));
      }
    } catch {
      // A missing project/RTP Audio/SE folder simply yields no candidates.
    }
  }
  if (token !== generation) return;
  files.value = [...next].map(([name, path]) => ({ name, path })).sort((a, b) => a.name.localeCompare(b.name));
};

const stop = (): void => {
  player.value?.pause();
  player.value = null;
};

const audition = (sound: SoundValue): void => {
  auditionError.value = '';
  stop();
  if (!sound.name) return;
  const match = files.value.find((file) => file.name.toLowerCase() === sound.name.toLowerCase());
  if (!match) {
    auditionError.value = localized('Sound file not found', '未找到音效文件') + `: ${sound.name}`;
    return;
  }
  const audio = new Audio(getFileUrl(match.path));
  audio.volume = Math.min(1, Math.max(0, sound.volume / 100));
  audio.preservesPitch = false;
  audio.playbackRate = Math.min(2, Math.max(0.5, sound.pitch / 100));
  player.value = audio;
  void audio.play().catch((cause: unknown) => {
    auditionError.value = cause instanceof Error ? cause.message : String(cause);
  });
};

const commit = (index: number, patch: Partial<SoundValue>): void => {
  const next = items.value.slice();
  while (next.length < SLOT_COUNT) next.push(toSound(undefined));
  next[index] = { ...toSound(next[index]), ...patch };
  emit('update:modelValue', next);
};

const setNumber = (index: number, key: 'volume' | 'pitch', event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const value = Number(target.value);
  if (!Number.isFinite(value)) return;
  commit(index, { [key]: Math.round(value) });
};

const setName = (index: number, event: Event): void => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  commit(index, { name: target.value });
};

watch([projectAudioDir, rtpAudioDir, () => store.resourceVersion], () => {
  void loadFiles();
}, { immediate: true });

onBeforeUnmount(stop);
</script>

<template>
  <div
    class="rmva-system-widget rmva-system-sounds"
    :data-field="field.name"
  >
    <p class="rmva-system-sounds__hint">
      {{ localized('Each row is one fixed RGSS system sound slot. Preview plays the selected SE with its volume and pitch.', '每行对应一个固定的 RGSS 系统音效槽位。试听会按当前音量与音调播放所选音效。') }}
    </p>
    <div
      v-for="(sound, index) in slots"
      :key="index"
      class="rmva-system-sounds__row"
      :data-sound-index="index"
    >
      <span class="rmva-system-sounds__purpose">{{ localized(PURPOSES[index].en, PURPOSES[index].zh) }}</span>
      <select
        class="rmva-system-sounds__control"
        :aria-label="localized(PURPOSES[index].en, PURPOSES[index].zh)"
        :value="sound.name"
        @focus="activeSlot = index"
        @blur="activeSlot = null"
        @change="setName(index, $event)"
      >
        <option value="">
          {{ $t('common.none') }}
        </option>
        <option
          v-if="sound.name && (activeSlot !== index || !files.some((file) => file.name.toLowerCase() === sound.name.toLowerCase()))"
          :value="sound.name"
        >
          {{ sound.name }}
        </option>
        <option
          v-for="file in activeSlot === index ? files : []"
          :key="file.name"
          :value="file.name"
        >
          {{ file.name }}
        </option>
      </select>
      <label class="rmva-system-sounds__number">
        <span>{{ localized('Volume', '音量') }}</span>
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          :value="sound.volume"
          @input="setNumber(index, 'volume', $event)"
        >
      </label>
      <label class="rmva-system-sounds__number">
        <span>{{ localized('Pitch', '音调') }}</span>
        <input
          type="number"
          min="50"
          max="150"
          step="1"
          :value="sound.pitch"
          @input="setNumber(index, 'pitch', $event)"
        >
      </label>
      <button
        type="button"
        class="rmva-system-sounds__preview"
        :disabled="!sound.name"
        @click="audition(sound)"
      >
        {{ localized('Preview', '试听') }}
      </button>
    </div>
    <p
      v-if="auditionError"
      class="rmva-system-sounds__error"
    >
      {{ auditionError }}
    </p>
  </div>
</template>

<style scoped>
.rmva-system-sounds {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-system-sounds__hint {
  margin: 0 0 2px;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  line-height: 1.4;
}

.rmva-system-sounds__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 6px 8px;
}

.rmva-system-sounds__purpose {
  grid-column: 1 / -1;
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-system-sounds__control,
.rmva-system-sounds__number input {
  width: 100%;
  box-sizing: border-box;
  background: var(--medot-canvas, #0d1117);
  border: 1px solid var(--medot-border, #30363d);
  color: var(--medot-text-strong, #e6edf3);
  border-radius: var(--ui-radius, 0px);
  padding: 6px 8px;
  font: inherit;
  outline: none;
}

.rmva-system-sounds__control:focus,
.rmva-system-sounds__number input:focus {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-system-sounds__number {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.rmva-system-sounds__number span {
  color: var(--medot-muted, #8b949e);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.rmva-system-sounds__preview {
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  padding: 6px 10px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.rmva-system-sounds__preview:hover,
.rmva-system-sounds__preview:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  color: var(--medot-accent, #58a6ff);
  outline: none;
}

.rmva-system-sounds__preview:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rmva-system-sounds__error {
  margin: 0;
  color: var(--medot-danger, #f85149);
  font-size: 12px;
}

@container database-field (max-width: 420px) {
  .rmva-system-sounds__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .rmva-system-sounds__purpose {
    grid-column: 1 / -1;
  }
}
</style>
