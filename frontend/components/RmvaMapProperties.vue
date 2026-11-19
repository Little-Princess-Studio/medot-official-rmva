<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { readRmvaState } from '../projectWorkflow';
import {
  RMVA_MAP_PROPERTIES_KEY,
  defaultRmvaMapProperties,
  normalizeRmvaMapProperties,
  readRmvaMapPropertiesFromGraph,
  type RmvaMapAudio,
  type RmvaMapEncounter,
  type RmvaMapProperties
} from '../mapProperties';
import type { CommandField } from '../database/commandEditing/types';
import type { JsonGraph } from '../eventCommands';
import RmvaBattlebackPreview from './RmvaBattlebackPreview.vue';
import RmvaCommandObject from './RmvaCommandObject.vue';
import RmvaCommandReference from './RmvaCommandReference.vue';
import RmvaCommandResource from './RmvaCommandResource.vue';

/**
 * RPG::Map properties the tile editor does not own (encounters, parallax,
 * scroll behaviour, battlebacks, autoplay audio, ...). The panel edits
 * `formatData.rmvaProperties`; the RMVA save hook patches it onto the retained
 * native ivars and leaves every other ivar byte-identical.
 */
const props = defineProps<{ mapKey?: string }>();

const store = useProjectStore();
const database = useDatabaseStore();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const label = (en: string, zh: string): string => chinese.value ? zh : en;
const mapKey = computed(() => props.mapKey ?? store.currentMapId);
const currentMap = computed(() => store.project.maps[mapKey.value] ?? null);
const ready = ref(false);
const error = ref('');
let generation = 0;

const properties = computed<RmvaMapProperties>(() => {
  const stored = currentMap.value?.formatData?.[RMVA_MAP_PROPERTIES_KEY];
  return normalizeRmvaMapProperties(stored) ?? defaultRmvaMapProperties();
});

function commit(next: RmvaMapProperties): void {
  const map = currentMap.value;
  if (!map) return;
  map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: next };
}

function set<Key extends keyof RmvaMapProperties>(key: Key, value: RmvaMapProperties[Key]): void {
  commit({ ...properties.value, [key]: value });
}

function setAudio(key: 'bgm' | 'bgs', value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const entry = value as Partial<RmvaMapAudio>;
  set(key, {
    name: typeof entry.name === 'string' ? entry.name : '',
    volume: typeof entry.volume === 'number' ? entry.volume : properties.value[key].volume,
    pitch: typeof entry.pitch === 'number' ? entry.pitch : properties.value[key].pitch
  });
}

function checked(event: Event): boolean {
  return event.target instanceof HTMLInputElement && event.target.checked;
}

function text(event: Event): string {
  return event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ? event.target.value : '';
}

function numberValue(event: Event, fallback: number): number {
  const value = Number(text(event));
  return Number.isFinite(value) ? value : fallback;
}

function setEncounters(encounters: RmvaMapEncounter[]): void {
  set('encounters', encounters);
}

function updateEncounter(index: number, patch: Partial<RmvaMapEncounter>): void {
  setEncounters(properties.value.encounters.map((entry, position) => position === index ? { ...entry, ...patch } : entry));
}

function addEncounter(): void {
  setEncounters([...properties.value.encounters, { troopId: 1, weight: 10, regionSet: [], sourceIndex: -1 }]);
}

function removeEncounter(index: number): void {
  setEncounters(properties.value.encounters.filter((_entry, position) => position !== index));
}

function regions(event: Event): void {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const selected = [...event.target.selectedOptions]
    .map((option) => Number(option.value))
    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 63)
    .sort((left, right) => left - right);
  if (event.target.dataset.encounter !== undefined) {
    updateEncounter(Number(event.target.dataset.encounter), { regionSet: selected });
  }
}

/** Native map graph seeds the panel for projects saved before this metadata existed. */
async function seed(): Promise<void> {
  const token = ++generation;
  ready.value = false;
  error.value = '';
  const map = currentMap.value;
  if (!map) return;
  if (normalizeRmvaMapProperties(map.formatData?.[RMVA_MAP_PROPERTIES_KEY])) {
    ready.value = true;
    return;
  }
  let next = defaultRmvaMapProperties();
  if (store.project.projectPath) {
    try {
      const { state } = await readRmvaState(store.project.projectPath);
      const native = typeof map.formatData?.rmvaMapId === 'number' ? map.formatData.rmvaMapId : Number(mapKey.value);
      const file = Number.isInteger(native) && native > 0 ? `Map${String(native).padStart(3, '0')}.rvdata2` : '';
      const graph = file ? state.graphs[file] : undefined;
      if (graph) next = readRmvaMapPropertiesFromGraph(graph as JsonGraph);
    } catch (cause) {
      if (token !== generation) return;
      error.value = cause instanceof Error ? cause.message : String(cause);
      return;
    }
  }
  if (token !== generation) return;
  if (currentMap.value === map) {
    map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: next };
    ready.value = true;
  }
}

watch(() => [mapKey.value, store.project.projectPath], () => void seed(), { immediate: true });

const tilesetOptions = computed(() => Object.entries(database.database['tilesets'] ?? {}).flatMap(([id, row]) => {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
  const numeric = Number(id);
  if (!Number.isFinite(numeric)) return [];
  return [{ value: numeric, label: `${String('name' in row && row.name ? row.name : id)} [${id}]` }];
}));

const scrollTypes = computed(() => chinese.value
  ? ['不循环', '纵向循环', '横向循环', '纵向与横向循环']
  : ['No loop', 'Loop vertically', 'Loop horizontally', 'Loop both']);

const regionIds = Array.from({ length: 64 }, (_entry, index) => index);

function setTileset(event: Event): void {
  const map = currentMap.value;
  if (!map) return;
  const value = Number(text(event));
  if (Number.isFinite(value)) map.tilesetId = value;
}

const parallaxField = computed<Extract<CommandField, { kind: 'resource' }>>(() => ({
  kind: 'resource',
  index: 0,
  label: label('Parallax image', '远景图片'),
  directory: 'Graphics/Parallaxes',
  preview: 'image'
}));

const battleback1Field = computed<Extract<CommandField, { kind: 'resource' }>>(() => ({
  kind: 'resource',
  index: 0,
  label: label('Battleback 1', '战斗背景一'),
  directory: 'Graphics/Battlebacks1',
  preview: 'image'
}));

const battleback2Field = computed<Extract<CommandField, { kind: 'resource' }>>(() => ({
  kind: 'resource',
  index: 1,
  label: label('Battleback 2', '战斗背景二'),
  directory: 'Graphics/Battlebacks2',
  preview: 'image'
}));
</script>

<template>
  <section
    class="map-properties"
    :aria-label="label('Map properties', '地图属性')"
  >
    <p
      v-if="!currentMap"
      class="map-properties__empty"
    >
      {{ label('No map selected', '未选择地图') }}
    </p>
    <template v-else-if="ready">
      <fieldset>
        <legend>{{ label('General', '基本') }}</legend>
        <label>{{ label('Display name', '显示名称') }}<input
          type="text"
          :value="properties.displayName"
          @change="set('displayName', text($event))"
        ></label>
        <label>{{ label('Tileset', '图块集') }}<select
          :value="String(currentMap.tilesetId ?? 1)"
          @change="setTileset"
        >
          <option
            v-if="!tilesetOptions.some((entry) => entry.value === Number(currentMap.tilesetId ?? 1))"
            :value="String(currentMap.tilesetId ?? 1)"
          >
            {{ label('Missing', '未找到') }} [{{ currentMap.tilesetId ?? 1 }}]
          </option>
          <option
            v-for="entry in tilesetOptions"
            :key="entry.value"
            :value="String(entry.value)"
          >
            {{ entry.label }}
          </option>
        </select></label>
        <label>{{ label('Scroll type', '滚动类型') }}<select
          :value="String(properties.scrollType)"
          @change="set('scrollType', Number(text($event)))"
        >
          <option
            v-for="(name, index) in scrollTypes"
            :key="index"
            :value="String(index)"
          >
            {{ name }}
          </option>
        </select></label>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.disableDashing"
          @change="set('disableDashing', checked($event))"
        >{{ label('Disable dashing', '禁止冲刺') }}</label>
      </fieldset>

      <fieldset>
        <legend>{{ label('Encounters', '遇敌') }}</legend>
        <label>{{ label('Average encounter steps', '平均遇敌步数') }}<input
          type="number"
          min="1"
          :value="properties.encounterStep"
          @change="set('encounterStep', numberValue($event, properties.encounterStep))"
        ></label>
        <div class="map-properties__table">
          <header>
            <span>{{ label('Troop', '敌群') }}</span>
            <span>{{ label('Weight', '权重') }}</span>
            <span>{{ label('Regions', '区域') }}</span>
            <span />
          </header>
          <div
            v-for="(encounter, index) in properties.encounters"
            :key="index"
            class="map-properties__row"
          >
            <RmvaCommandReference
              source="troops"
              :model-value="encounter.troopId"
              @update:model-value="updateEncounter(index, { troopId: Number($event) })"
            />
            <input
              type="number"
              min="1"
              :aria-label="label('Encounter weight', '遇敌权重')"
              :value="encounter.weight"
              @change="updateEncounter(index, { weight: numberValue($event, encounter.weight) })"
            >
            <select
              multiple
              size="4"
              :aria-label="label('Encounter regions', '遇敌区域')"
              :data-encounter="index"
              @change="regions"
            >
              <option
                v-for="region in regionIds"
                :key="region"
                :value="region"
                :selected="encounter.regionSet.includes(region)"
              >
                {{ region }}
              </option>
            </select>
            <button
              type="button"
              @click="removeEncounter(index)"
            >
              {{ label('Remove', '删除') }}
            </button>
          </div>
          <p
            v-if="properties.encounters.length === 0"
            class="map-properties__empty"
          >
            {{ label('No encounter troops', '没有遇敌敌群') }}
          </p>
        </div>
        <button
          type="button"
          @click="addEncounter"
        >
          {{ label('Add troop', '添加敌群') }}
        </button>
      </fieldset>

      <fieldset>
        <legend>{{ label('Parallax', '远景') }}</legend>
        <RmvaCommandResource
          :field="parallaxField"
          :model-value="properties.parallaxName"
          @update:model-value="set('parallaxName', String($event))"
        />
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.parallaxLoopX"
          @change="set('parallaxLoopX', checked($event))"
        >{{ label('Loop horizontally', '横向循环') }}</label>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.parallaxLoopY"
          @change="set('parallaxLoopY', checked($event))"
        >{{ label('Loop vertically', '纵向循环') }}</label>
        <label>{{ label('Horizontal speed', '横向速度') }}<input
          type="number"
          min="-32"
          max="32"
          :disabled="!properties.parallaxLoopX"
          :value="properties.parallaxSx"
          @change="set('parallaxSx', numberValue($event, properties.parallaxSx))"
        ></label>
        <label>{{ label('Vertical speed', '纵向速度') }}<input
          type="number"
          min="-32"
          max="32"
          :disabled="!properties.parallaxLoopY"
          :value="properties.parallaxSy"
          @change="set('parallaxSy', numberValue($event, properties.parallaxSy))"
        ></label>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.parallaxShow"
          @change="set('parallaxShow', checked($event))"
        >{{ label('Show in map editor', '地图编辑器中显示') }}</label>
      </fieldset>

      <fieldset>
        <legend>{{ label('Battlebacks', '战斗背景') }}</legend>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.specifyBattleback"
          @change="set('specifyBattleback', checked($event))"
        >{{ label('Specify battlebacks', '指定战斗背景') }}</label>
        <template v-if="properties.specifyBattleback">
          <RmvaCommandResource
            :field="battleback1Field"
            :model-value="properties.battleback1Name"
            @update:model-value="set('battleback1Name', String($event))"
          />
          <RmvaCommandResource
            :field="battleback2Field"
            :model-value="properties.battleback2Name"
            @update:model-value="set('battleback2Name', String($event))"
          />
          <RmvaBattlebackPreview
            :first="properties.battleback1Name"
            :second="properties.battleback2Name"
          />
        </template>
      </fieldset>

      <fieldset>
        <legend>{{ label('Autoplay BGM', '自动播放 BGM') }}</legend>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.autoplayBgm"
          @change="set('autoplayBgm', checked($event))"
        >{{ label('Autoplay BGM', '自动播放 BGM') }}</label>
        <RmvaCommandObject
          v-if="properties.autoplayBgm"
          kind="audio"
          directory="Audio/BGM"
          :model-value="properties.bgm"
          @update:model-value="setAudio('bgm', $event)"
        />
      </fieldset>

      <fieldset>
        <legend>{{ label('Autoplay BGS', '自动播放 BGS') }}</legend>
        <label class="map-properties__check"><input
          type="checkbox"
          :checked="properties.autoplayBgs"
          @change="set('autoplayBgs', checked($event))"
        >{{ label('Autoplay BGS', '自动播放 BGS') }}</label>
        <RmvaCommandObject
          v-if="properties.autoplayBgs"
          kind="audio"
          directory="Audio/BGS"
          :model-value="properties.bgs"
          @update:model-value="setAudio('bgs', $event)"
        />
      </fieldset>
    </template>
    <p
      v-else
      class="map-properties__empty"
    >
      {{ error || label('Loading map properties…', '正在载入地图属性…') }}
    </p>
  </section>
</template>

<style scoped>
.map-properties { display: flex; flex-direction: column; gap: 12px; padding: 12px; color: var(--medot-text-strong, #e6edf3); }
fieldset { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 10px 12px; border: 1px solid var(--medot-border, #30363d); border-radius: var(--ui-radius, 0px); }
legend { padding: 0 4px; color: var(--medot-muted, #8b949e); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
label { display: grid; grid-template-columns: minmax(110px, 170px) minmax(0, 1fr); gap: 8px; align-items: center; }
label.map-properties__check { display: flex; align-items: center; gap: 8px; }
input, select { min-height: 30px; min-width: 0; padding: 5px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
button { min-height: 30px; padding: 5px 12px; background: var(--medot-canvas, #0d1117); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); font: inherit; cursor: pointer; }
button:hover { border-color: var(--medot-accent, #58a6ff); }
.map-properties__table { display: flex; flex-direction: column; gap: 6px; }
.map-properties__table header, .map-properties__row { display: grid; grid-template-columns: minmax(160px, 2fr) minmax(70px, 1fr) minmax(80px, 1fr) auto; gap: 8px; align-items: start; }
.map-properties__table header { color: var(--medot-muted, #8b949e); font-size: 12px; }
.map-properties__row select { min-height: 84px; }
.map-properties__empty { margin: 0; color: var(--medot-muted, #8b949e); }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
@media (max-width: 700px) {
  label { grid-template-columns: minmax(0, 1fr); gap: 3px; }
  .map-properties__table header { display: none; }
  .map-properties__row { grid-template-columns: minmax(0, 1fr); }
}
</style>
