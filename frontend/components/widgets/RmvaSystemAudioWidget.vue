<script setup lang="ts">
import { computed } from 'vue';
import type { FieldSchema } from '@core/schema/types';
import RmvaCommandObject from '../RmvaCommandObject.vue';

/**
 * RPG::System BGM/ME slot (titleBgm, battleBgm, battleEndMe, gameoverMe).
 *
 * The mapper stores these as plain `{ name, volume, pitch }` objects, so this
 * widget delegates to the shared command-object audio editor: a directory
 * scoped resource picker with audition, volume/pitch sliders, and a draft
 * dialog with Cancel/Apply. The editor spreads the incoming object, so unknown
 * fields on the audio value survive every edit, and nothing is emitted on mount.
 */
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: unknown): void;
}>();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const audio = computed<Record<string, unknown>>(() => isRecord(props.modelValue) ? props.modelValue : {});

/** BGM and ME live in separate RMVA audio folders; unknown names still infer by suffix. */
const directory = computed<string>(() => {
  const name = props.field.name;
  if (name === 'battleEndMe' || name === 'gameoverMe') return 'Audio/ME';
  if (name === 'titleBgm' || name === 'battleBgm') return 'Audio/BGM';
  return /me$/i.test(name) ? 'Audio/ME' : 'Audio/BGM';
});
</script>

<template>
  <div
    class="rmva-system-widget rmva-system-audio"
    :data-field="field.name"
    :data-directory="directory"
  >
    <RmvaCommandObject
      kind="audio"
      :directory="directory"
      :model-value="audio"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>

<style scoped>
.rmva-system-audio {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--medot-text-strong, #e6edf3);
  font-size: 13px;
}

.rmva-system-audio :deep(.object-trigger) {
  width: 100%;
  justify-content: space-between;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-surface, #161b22);
  color: var(--medot-text-strong, #e6edf3);
  padding: 8px 10px;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.rmva-system-audio :deep(.object-trigger:hover),
.rmva-system-audio :deep(.object-trigger:focus-visible) {
  border-color: var(--medot-accent, #58a6ff);
  background: var(--medot-raised, #21262d);
  outline: none;
}
</style>
