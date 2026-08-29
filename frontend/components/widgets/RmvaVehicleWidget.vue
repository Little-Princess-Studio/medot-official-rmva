<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '../../../../i18n';
import type { FieldSchema } from '../../../../schema/types';

const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const $t = i18n.global.t;

type VehicleTextField = 'characterName';
type VehicleNumberField = 'characterIndex' | 'startMapId' | 'startX' | 'startY';
type VehicleBgmTextField = 'name';
type VehicleBgmNumberField = 'volume' | 'pitch';

interface VehicleBgm {
  name: string;
  volume: number;
  pitch: number;
  [key: string]: unknown;
}

interface VehicleValue {
  characterName: string;
  characterIndex: number;
  bgm: VehicleBgm;
  startMapId: number;
  startX: number;
  startY: number;
  [key: string]: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isVehicleBgm = (value: unknown): value is VehicleBgm => {
  if (!isRecord(value)) return false;
  return typeof value.name === 'string' && typeof value.volume === 'number' && typeof value.pitch === 'number';
};

const isVehicleValue = (value: unknown): value is VehicleValue => {
  if (!isRecord(value)) return false;
  return typeof value.characterName === 'string' && typeof value.characterIndex === 'number' && isVehicleBgm(value.bgm) &&
    typeof value.startMapId === 'number' && typeof value.startX === 'number' && typeof value.startY === 'number';
};

const vehicle = computed<VehicleValue | undefined>(() => isVehicleValue(props.modelValue) ? props.modelValue : undefined);

const bgmSummary = computed<string>(() => {
  if (!vehicle.value) return '';
  const bgmName = vehicle.value.bgm.name.length > 0 ? vehicle.value.bgm.name : 'None';
  return `${bgmName} (${vehicle.value.bgm.volume}/${vehicle.value.bgm.pitch})`;
});

const handleTextInput = (fieldName: VehicleTextField, event: Event): void => {
  if (!vehicle.value) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  emit('update:modelValue', {
    ...vehicle.value,
    [fieldName]: target.value
  });
};

const handleNumberInput = (fieldName: VehicleNumberField, event: Event): void => {
  if (!vehicle.value) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const nextValue = Number(target.value);
  if (!Number.isFinite(nextValue)) return;

  emit('update:modelValue', {
    ...vehicle.value,
    [fieldName]: nextValue
  });
};

const handleBgmTextInput = (fieldName: VehicleBgmTextField, event: Event): void => {
  if (!vehicle.value) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  emit('update:modelValue', {
    ...vehicle.value,
    bgm: {
      ...vehicle.value.bgm,
      [fieldName]: target.value
    }
  });
};

const handleBgmNumberInput = (fieldName: VehicleBgmNumberField, event: Event): void => {
  if (!vehicle.value) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const nextValue = Number(target.value);
  if (!Number.isFinite(nextValue)) return;

  emit('update:modelValue', {
    ...vehicle.value,
    bgm: {
      ...vehicle.value.bgm,
      [fieldName]: nextValue
    }
  });
};
</script>

<template>
  <div
    class="rmva-vehicle-widget"
    :data-field="field.name"
  >
    <template v-if="vehicle">
      <label class="rmva-vehicle-widget__row">
        <span class="rmva-vehicle-widget__label">Character <span class="rmva-vehicle-widget__current">{{ vehicle.characterName }}</span></span>
        <input
          class="rmva-vehicle-widget__input"
          type="text"
          data-vehicle-field="characterName"
          :value="vehicle.characterName"
          @input="handleTextInput('characterName', $event)"
        >
      </label>
      <label class="rmva-vehicle-widget__row">
        <span class="rmva-vehicle-widget__label">Index <span class="rmva-vehicle-widget__current">{{ vehicle.characterIndex }}</span></span>
        <input
          class="rmva-vehicle-widget__input"
          type="number"
          data-vehicle-field="characterIndex"
          :value="vehicle.characterIndex"
          @input="handleNumberInput('characterIndex', $event)"
        >
      </label>
      <section class="rmva-vehicle-widget__row rmva-vehicle-widget__row--wide">
        <span class="rmva-vehicle-widget__label">BGM <span class="rmva-vehicle-widget__current">{{ bgmSummary }}</span></span>
        <div class="rmva-vehicle-widget__inline-grid">
          <label class="rmva-vehicle-widget__field">
            <span class="rmva-vehicle-widget__sub-label">Name</span>
            <input
              class="rmva-vehicle-widget__input"
              type="text"
              data-vehicle-field="bgm.name"
              :value="vehicle.bgm.name"
              @input="handleBgmTextInput('name', $event)"
            >
          </label>
          <label class="rmva-vehicle-widget__field">
            <span class="rmva-vehicle-widget__sub-label">Volume</span>
            <input
              class="rmva-vehicle-widget__input"
              type="number"
              data-vehicle-field="bgm.volume"
              :value="vehicle.bgm.volume"
              @input="handleBgmNumberInput('volume', $event)"
            >
          </label>
          <label class="rmva-vehicle-widget__field">
            <span class="rmva-vehicle-widget__sub-label">Pitch</span>
            <input
              class="rmva-vehicle-widget__input"
              type="number"
              data-vehicle-field="bgm.pitch"
              :value="vehicle.bgm.pitch"
              @input="handleBgmNumberInput('pitch', $event)"
            >
          </label>
        </div>
      </section>
      <label class="rmva-vehicle-widget__row">
        <span class="rmva-vehicle-widget__label">Start Map <span class="rmva-vehicle-widget__current">Map {{ vehicle.startMapId }}</span></span>
        <input
          class="rmva-vehicle-widget__input"
          type="number"
          data-vehicle-field="startMapId"
          :value="vehicle.startMapId"
          @input="handleNumberInput('startMapId', $event)"
        >
      </label>
      <section class="rmva-vehicle-widget__row rmva-vehicle-widget__row--wide">
        <span class="rmva-vehicle-widget__label">Start Position <span class="rmva-vehicle-widget__current">({{ vehicle.startX }}, {{ vehicle.startY }})</span></span>
        <div class="rmva-vehicle-widget__inline-grid rmva-vehicle-widget__inline-grid--position">
          <label class="rmva-vehicle-widget__field">
            <span class="rmva-vehicle-widget__sub-label">X</span>
            <input
              class="rmva-vehicle-widget__input"
              type="number"
              data-vehicle-field="startX"
              :value="vehicle.startX"
              @input="handleNumberInput('startX', $event)"
            >
          </label>
          <label class="rmva-vehicle-widget__field">
            <span class="rmva-vehicle-widget__sub-label">Y</span>
            <input
              class="rmva-vehicle-widget__input"
              type="number"
              data-vehicle-field="startY"
              :value="vehicle.startY"
              @input="handleNumberInput('startY', $event)"
            >
          </label>
        </div>
      </section>
    </template>
    <p
      v-else
      class="rmva-vehicle-widget__empty"
    >
      {{ $t('common.none') }}
    </p>
  </div>
</template>

<style scoped>
.rmva-vehicle-widget {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  color: #e6edf3;
  font-size: 13px;
}

.rmva-vehicle-widget__row {
  display: grid;
  grid-template-columns: minmax(96px, 0.42fr) minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #161b22;
  padding: 8px 10px;
}

.rmva-vehicle-widget__row--wide {
  grid-column: 1 / -1;
}

.rmva-vehicle-widget__label {
  color: #8b949e;
  font-size: 12px;
  font-weight: 600;
}

.rmva-vehicle-widget__current {
  display: block;
  overflow: hidden;
  color: #e6edf3;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rmva-vehicle-widget__inline-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) repeat(2, minmax(72px, 0.75fr));
  gap: 8px;
}

.rmva-vehicle-widget__inline-grid--position {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.rmva-vehicle-widget__field {
  display: grid;
  gap: 4px;
}

.rmva-vehicle-widget__sub-label {
  color: #8b949e;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.rmva-vehicle-widget__input {
  width: 100%;
  box-sizing: border-box;
  background: #0d1117;
  border: 1px solid #30363d;
  color: #e6edf3;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.rmva-vehicle-widget__input:focus {
  border-color: #58a6ff;
  box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.18);
}

.rmva-vehicle-widget__empty {
  grid-column: 1 / -1;
  margin: 0;
  color: #8b949e;
  font-size: 13px;
  font-style: italic;
}
</style>
