<script setup lang="ts">
import { computed, inject } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import { useProjectStore } from '@core/store/useProjectStore';
import RmvaCommandLocation from '../RmvaCommandLocation.vue';
import RmvaCommandMapPreview from '../RmvaCommandMapPreview.vue';
import RmvaCommandReference from '../RmvaCommandReference.vue';

/**
 * Editor for the System starting position, bound to the `startMapId` field.
 *
 * `@start_map_id` / `@start_x` / `@start_y` are three sibling scalars that only
 * make sense together, so this widget injects the SchemaForm row context and
 * writes all three ATOMICALLY through `setFields` (one emit, no stale merges).
 * The map picker reuses the event-command `RmvaCommandReference` (tree + map
 * preview) and the position picker reuses `RmvaCommandLocation` (click a tile on
 * the real map render) instead of duplicating either control.
 *
 * Standalone (no row context, e.g. a unit test) it degrades to emitting just its
 * own map id and hides the position editor, which cannot be persisted alone.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;
const store = useProjectStore();
const rowContext = inject(ROW_CONTEXT_KEY, undefined);

const localized = (en: string, zh: string): string =>
  i18n.global.locale.value === 'zh-CN' ? zh : en;

const toInt = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return null;
};

const row = computed<Readonly<Record<string, unknown>>>(() => rowContext?.row.value ?? {});

const mapId = computed<number | null>(() => toInt(row.value.startMapId) ?? toInt(props.modelValue));
const startX = computed<number>(() => toInt(row.value.startX) ?? 0);
const startY = computed<number>(() => toInt(row.value.startY) ?? 0);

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
  const id = mapId.value;
  if (id === null) return undefined;
  const key = mapKeyFor(id);
  if (key === undefined) return undefined;
  return maps.value.find((map) => map.key === key);
});

const mapLabel = computed<string>(() => {
  const id = mapId.value;
  if (id === null) return localized('No start map', '未设置初始地图');
  const map = selectedMap.value;
  return map ? `${localized('Map', '地图')} ${id} · ${map.name}` : `${localized('Missing map', '缺失地图')} #${id}`;
});

const positionLabel = computed<string>(() => `(${startX.value}, ${startY.value})`);

const clampAxis = (value: number, size: number): number => Math.min(size - 1, Math.max(0, value));

const writeStart = (nextMapId: number, nextX: number, nextY: number): void => {
  if (rowContext) {
    rowContext.setFields({ startMapId: nextMapId, startX: nextX, startY: nextY });
    return;
  }
  emit('update:modelValue', nextMapId);
};

const handleMapChange = (value: unknown): void => {
  const nextMapId = toInt(value);
  if (nextMapId === null) return;
  const key = mapKeyFor(nextMapId);
  const map = key === undefined ? undefined : maps.value.find((entry) => entry.key === key);
  const nextX = map ? clampAxis(startX.value, map.width) : startX.value;
  const nextY = map ? clampAxis(startY.value, map.height) : startY.value;
  writeStart(nextMapId, nextX, nextY);
};

const handlePositionSelect = (x: number, y: number): void => {
  const id = mapId.value;
  if (id === null) return;
  const map = selectedMap.value;
  writeStart(
    id,
    map ? clampAxis(Math.trunc(x), map.width) : Math.trunc(x),
    map ? clampAxis(Math.trunc(y), map.height) : Math.trunc(y)
  );
};
</script>

<template>
  <div
    class="rmva-system-widget rmva-location-widget"
    :data-field="field.name"
  >
    <header class="rmva-system-widget__header">
      <span class="rmva-system-widget__title">{{ localized('Starting position', '初始位置') }}</span>
      <span class="rmva-system-widget__badge">{{ positionLabel }}</span>
    </header>

    <div class="rmva-location-widget__summary">
      <span class="rmva-location-widget__map">{{ mapLabel }}</span>
      <span
        v-if="selectedMap"
        class="rmva-location-widget__dims"
      >{{ selectedMap.width }} × {{ selectedMap.height }}</span>
    </div>

    <div class="rmva-location-widget__controls">
      <div class="rmva-location-widget__control">
        <span class="rmva-location-widget__label">{{ localized('Start map', '初始地图') }}</span>
        <RmvaCommandReference
          source="maps"
          :model-value="mapId ?? undefined"
          @update:model-value="handleMapChange"
        />
      </div>
      <div
        v-if="rowContext"
        class="rmva-location-widget__control"
      >
        <span class="rmva-location-widget__label">{{ localized('Position', '坐标') }}</span>
        <RmvaCommandLocation
          v-if="mapId !== null"
          :map-id="mapId ?? undefined"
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

    <p
      v-if="!rowContext"
      class="rmva-location-widget__hint"
    >
      {{ localized('Open the System row to edit the start position.', '请在系统行中编辑初始位置。') }}
    </p>

    <div
      v-if="selectedMap"
      class="rmva-location-widget__preview"
    >
      <RmvaCommandMapPreview
        :map-key="selectedMap.key"
        :label="localized('Start map preview', '初始地图预览')"
      />
    </div>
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

.rmva-location-widget__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  padding: 8px 10px;
  margin-bottom: 10px;
}

.rmva-location-widget__map {
  color: var(--medot-text-strong, #e6edf3);
  font-weight: 700;
}

.rmva-location-widget__dims {
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
}

.rmva-location-widget__controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.rmva-location-widget__control {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.rmva-location-widget__label {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rmva-location-widget__hint {
  margin: 8px 0 0;
  color: var(--medot-muted, #8b949e);
  font-size: 12px;
  line-height: 1.4;
}

.rmva-location-widget__preview {
  margin-top: 10px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  padding: 8px;
}

.rmva-location-widget__preview :deep(.map-preview__stage) {
  max-width: 360px;
}

@container database-field (max-width: 420px) {
  .rmva-location-widget__controls {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
