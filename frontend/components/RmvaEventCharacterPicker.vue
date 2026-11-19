<script setup lang="ts">
import { i18n as commandI18n } from '@core/i18n';
const localized = (en: string, zh: string): string => commandI18n.global.locale.value === 'zh-CN' ? zh : en;
import { computed, ref } from 'vue';
import RmvaCommandResource from './RmvaCommandResource.vue';
import type { CommandField } from '../database/commandEditing/types';
const props = defineProps<{ characterName: unknown; characterIndex: unknown }>();
const emit = defineEmits<{ (event: 'select', name: string, index: number): void }>();
const dialog = ref<HTMLDialogElement | null>(null);
const name = ref('');
const index = ref(0);
const field = computed(() => ({ kind: 'resource', index: 0, label: localized('Character', '行走图'), directory: 'Graphics/Characters', preview: 'character', indexParameter: 1 } satisfies CommandField));
function open(): void { name.value = String(props.characterName ?? ''); index.value = Number(props.characterIndex ?? 0); dialog.value?.showModal(); }
function apply(): void { emit('select', name.value, index.value); dialog.value?.close(); }
function backdrop(event: MouseEvent): void { if (event.target === dialog.value) dialog.value?.close(); }
</script>
<template>
  <button
    type="button"
    class="character-picker"
    @click="open"
  >
    <RmvaCommandResource
      :field="field"
      :model-value="props.characterName"
      :index-value="props.characterIndex"
      front-preview
    />
    <span>{{ localized('Select character', '选择行走图') }}</span>
  </button>
  <dialog
    ref="dialog"
    :aria-label="localized('Character', '行走图')"
    @click="backdrop"
  >
    <h3>{{ localized('Character', '行走图') }}</h3>
    <RmvaCommandResource
      :field="field"
      :model-value="name"
      :index-value="index"
      inline
      @update:model-value="name = $event; index = 0"
      @update:index="index = $event"
      @select-cell="index = $event; apply()"
    />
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
<style scoped>
.character-picker { width:100%;padding:12px;display:flex;flex-direction:column;gap:12px;align-items:center;background:var(--medot-canvas, #0d1117);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px);cursor:pointer; }
dialog { width:min(640px,calc(100vw - 32px));max-height:85vh;overflow:auto;padding:20px;background:var(--medot-surface, #161b22);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px); }
dialog::backdrop { background:rgba(0,0,0,.65); }
footer { display:flex;justify-content:flex-end;gap:8px;margin-top:16px; }
footer button { padding:8px 16px;background:var(--medot-raised, #21262d);color:var(--medot-text-strong, #e6edf3);border:1px solid var(--medot-border-strong, #484f58);border-radius: var(--ui-radius, 0px);cursor:pointer; }
:focus-visible { outline:2px solid var(--medot-accent, #58a6ff);outline-offset:2px; }
</style>
