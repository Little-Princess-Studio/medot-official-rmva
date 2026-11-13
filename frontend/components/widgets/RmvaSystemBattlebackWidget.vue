<script setup lang="ts">
import { computed, inject } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import RmvaCommandResource from '../RmvaCommandResource.vue';
import RmvaBattlebackPreview from '../RmvaBattlebackPreview.vue';
const props = defineProps<{ field: FieldSchema; modelValue: unknown }>();
const emit = defineEmits<{ (event:'update:modelValue',value:unknown):void }>();
const row = inject(ROW_CONTEXT_KEY, null);
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const resource = computed(() => ({ kind:'resource' as const, index:0,label:chinese.value?'战斗背景':'Battle background', directory:props.field.name === 'battleback1Name'?'Graphics/Battlebacks1':'Graphics/Battlebacks2',preview:'image' as const }));
const secondResource = computed(() => ({ ...resource.value, directory: 'Graphics/Battlebacks2', label: chinese.value ? '战斗背景2' : 'Battle background 2' }));
const setSecond = (value: unknown): void => { row?.setField('battleback2Name', value); };
</script>
<template>
  <div class="rmva-system-widget">
    <div class="rmva-system-battleback-selectors">
      <RmvaCommandResource
        :field="resource"
        :model-value="String(modelValue ?? '')"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <RmvaCommandResource
        v-if="field.name === 'battleback1Name'"
        :field="secondResource"
        :model-value="String(row?.row.value.battleback2Name ?? '')"
        @update:model-value="setSecond"
      />
    </div>
    <RmvaBattlebackPreview
      :first="String(field.name === 'battleback1Name' ? modelValue : row?.row.value.battleback1Name ?? '')"
      :second="String(field.name === 'battleback2Name' ? modelValue : row?.row.value.battleback2Name ?? '')"
    />
  </div>
</template>
<style scoped>
.rmva-system-widget { display: grid; gap: 12px; }
.rmva-system-battleback-selectors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
</style>
