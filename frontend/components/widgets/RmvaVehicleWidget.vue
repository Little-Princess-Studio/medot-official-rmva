<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { useProjectStore } from '@core/store/useProjectStore';
import RmvaCommandLocation from '../RmvaCommandLocation.vue';
import RmvaCommandMapPreview from '../RmvaCommandMapPreview.vue';
import RmvaCommandObject from '../RmvaCommandObject.vue';
import RmvaCommandReference from '../RmvaCommandReference.vue';
import RmvaEventCharacterPicker from '../RmvaEventCharacterPicker.vue';

/**
 * Editor for a System vehicle (`@boat` / `@ship` / `@airship`).
 *
 * The mapper flattens the vehicle into a plain object — `characterName`,
 * `characterIndex`, `bgm` (`{name, volume, pitch}`) and `startMapId`/`startX`/
 * `startY` — so every edit emits a NEW object built by spreading the original:
 * any unknown field the native data carries survives untouched.
 *
 * Raw path/id text inputs are replaced by the existing shared controls:
 * `RmvaEventCharacterPicker` (character sheet + index), `RmvaCommandObject`
 * (audio name/volume/pitch with preview), `RmvaCommandReference` (map tree) and
 * `RmvaCommandLocation` (click a tile on the rendered map). The map preview
 * reuses `RmvaCommandMapPreview`.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();

const localized = (en: string, zh: string): string =>
  i18n.global.locale.value === 'zh-CN' ? zh : en;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return null;
};

const vehicle = computed<Record<string, unknown> | undefined>(() =>
  isRecord(props.modelValue) ? props.modelValue : undefined
);

const characterName = computed<string>(() => {
  const value = vehicle.value?.characterName;
  return typeof value === 'string' ? value : '';
});

const characterIndex = computed<number>(() => toInt(vehicle.value?.characterIndex) ?? 0);
const startMapId = computed<number | null>(() => toInt(vehicle.value?.startMapId));
const startX = computed<number>(() => toInt(vehicle.value?.startX) ?? 0);
const startY = computed<number>(() => toInt(vehicle.value?.startY) ?? 0);

const bgm = computed<Record<string, unknown>>(() => {
  const value = vehicle.value?.bgm;
  if (!isRecord(value)) return { name: '', volume: 100, pitch: 100 };
  return {
    volume: 100,
    pitch: 100,
    ...value,
    name: typeof value.name === 'string' ? value.name : ''
  };
});

const bgmSummary = computed<string>(() => {
  const name = typeof bgm.value.name === 'string' && bgm.value.name.length > 0 ? bgm.value.name : $t('common.none');
  return `${name} · ${String(bgm.value.volume)}% · ${String(bgm.value.pitch)}%`;
});

interface ProjectMapView {
  key: string;
  name: string;
  width: number;
  height: number;
}

const maps = computed<ProjectMapView[]>(() =>
  Object.entries(store.project.maps).flatMap(([key, map]): ProjectMapView[] => {
    if (!map) return [];
    const width = Number(map.width);
    const height = Number(map.height);
    return [{
      key,
      name: typeof map.name === 'string' && map.name.length > 0 ? map.name : key,
      width: Number.isFinite(width) && width > 0 ? Math.trunc(width) : 1,
      height: Number.isFinite(height) && height > 0 ? Math.trunc(height) : 1
    }];
  })
);

const mapKeyFor = (id: number): string | undefined => {
  const match = Object.entries(store.project.maps).find(([, map]) =>
    Number(map?.formatData?.rmvaMapId) === id
  );
  if (match) return match[0];
  return store.project.maps[String(id)] ? String(id) : undefined;
};

const selectedMap = computed<ProjectMapView | undefined>(() => {
  const id = startMapId.value;
  if (id === null) return undefined;
  const key = mapKeyFor(id);
  if (key === undefined) return undefined;
  return maps.value.find((map) => map.key === key);
});

const mapLabel = computed<string>(() => {
  const id = startMapId.value;
  if (id === null) return localized('No start map', '未设置初始地图');
  const map = selectedMap.value;
  return map ? `${localized('Map', '地图')} ${id} · ${map.name}` : `${localized('Missing map', '缺失地图')} #${id}`;
});

const clampAxis = (value: number, size: number): number => Math.min(size - 1, Math.max(0, value));

const commit = (patch: Record<string, unknown>): void => {
  if (!vehicle.value) return;
  emit('update:modelValue', { ...vehicle.value, ...patch });
};

const handleCharacterSelect = (name: string, index: number): void => {
  commit({ characterName: name, characterIndex: Math.max(0, Math.trunc(index)) });
};

const handleBgmChange = (value: unknown): void => {
  if (!isRecord(value)) return;
  commit({ bgm: { ...bgm.value, ...value } });
};

const handleMapChange = (value: unknown): void => {
  const nextMapId = toInt(value);
  if (nextMapId === null) return;
  const key = mapKeyFor(nextMapId);
  const map = key === undefined ? undefined : maps.value.find((entry) => entry.key === key);
  const nextX = map ? clampAxis(startX.value, map.width) : startX.value;
  const nextY = map ? clampAxis(startY.value, map.height) : startY.value;
  commit({ startMapId: nextMapId, startX: nextX, startY: nextY });
};

const handlePositionSelect = (x: number, y: number): void => {
  const map = selectedMap.value;
  commit({
    startX: map ? clampAxis(Math.trunc(x), map.width) : Math.trunc(x),
    startY: map ? clampAxis(Math.trunc(y), map.height) : Math.trunc(y)
  });
};
</script>

<template>
  <div
    class="rmva-system-widget rmva-vehicle-widget"
    :data-field="field.name"
  >
    <template v-if="vehicle">
      <header class="rmva-system-widget__header">
        <span class="rmva-system-widget__title">{{ field.label }}</span>
        <span class="rmva-system-widget__badge">{{ characterName || $t('common.none') }} · #{{ characterIndex }}</span>
      </header>

      <div class="rmva-vehicle-widget__grid">
        <section class="rmva-vehicle-widget__panel">
          <span class="rmva-vehicle-widget__label">{{ localized('Character', '行走图') }}</span>
          <RmvaEventCharacterPicker
            :character-name="characterName"
            :character-index="characterIndex"
            @select="handleCharacterSelect"
          />
        </section>

        <section class="rmva-vehicle-widget__panel">
          <span class="rmva-vehicle-widget__label">{{ localized('BGM', '背景音乐') }}</span>
          <p class="rmva-vehicle-widget__summary">
            {{ bgmSummary }}
          </p>
          <RmvaCommandObject
            kind="audio"
            directory="Audio/BGM"
            :model-value="bgm"
            @update:model-value="handleBgmChange"
          />
        </section>

        <section class="rmva-vehicle-widget__panel rmva-vehicle-widget__panel--wide">
          <div class="rmva-vehicle-widget__panel-heading">
            <span class="rmva-vehicle-widget__label">{{ localized('Start position', '初始位置') }}</span>
            <span class="rmva-vehicle-widget__summary">{{ mapLabel }} · ({{ startX }}, {{ startY }})</span>
          </div>
          <div class="rmva-vehicle-widget__controls">
            <div class="rmva-vehicle-widget__control">
              <span class="rmva-vehicle-widget__sub-label">{{ localized('Map', '地图') }}</span>
              <RmvaCommandReference
                source="maps"
                :model-value="startMapId ?? undefined"
                @update:model-value="handleMapChange"
              />
            </div>
            <div class="rmva-vehicle-widget__control">
              <span class="rmva-vehicle-widget__sub-label">{{ localized('Tile', '坐标') }}</span>
              <RmvaCommandLocation
                v-if="startMapId !== null"
                :map-id="startMapId ?? undefined"
                :x="startX"
                :y="startY"
                @select="handlePositionSelect"
              />
              <p
                v-else
                class="rmva-system-widget__empty"
              >
                {{ $t('common.none') }}
              </p>
            </div>
          </div>
        </section>

        <section
          v-if="selectedMap"
          class="rmva-vehicle-widget__panel rmva-vehicle-widget__panel--wide"
        >
          <RmvaCommandMapPreview
            :map-key="selectedMap.key"
            :label="localized('Start map preview', '初始地图预览')"
          />
        </section>
      </div>
    </template>
    <p
      v-else
      class="rmva-system-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-system-widget {
  grid-column: 1 / -1;
  width: 100%;
  box-sizing: border-box;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-system-widget__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.rmva-system-widget__title {
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
  font-weight: 700;
}

.rmva-system-widget__badge {
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-accent-rgb, 88 166 255) / 0.12);
  color: var(--medot-accent, #58a6ff);
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
}

.rmva-system-widget__empty {
  margin: 0;
  color: var(--medot-muted, #8b949e);
  font-size: 13px;
  font-style: italic;
}

.rmva-vehicle-widget__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rmva-vehicle-widget__panel {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 10px;
}

.rmva-vehicle-widget__panel--wide {
  grid-column: 1 / -1;
}

.rmva-vehicle-widget__panel-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.rmva-vehicle-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rmva-vehicle-widget__sub-label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
}

.rmva-vehicle-widget__summary {
  margin: 0;
  overflow: hidden;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-vehicle-widget__controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rmva-vehicle-widget__control {
  display: grid;
  gap: 5px;
  min-width: 0;
}

@media (max-width: 860px) {
  .rmva-vehicle-widget__grid,
  .rmva-vehicle-widget__controls {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
