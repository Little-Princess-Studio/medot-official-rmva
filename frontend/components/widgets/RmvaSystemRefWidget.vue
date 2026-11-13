<script setup lang="ts">
import { computed, inject } from 'vue';
import type { FieldSchema } from '@core/schema/types';
import { ROW_CONTEXT_KEY } from '@core/schema/rowContext';
import RmvaRefSelect from './RmvaRefSelect.vue';
const props=defineProps<{field:FieldSchema;modelValue:unknown}>();
const emit=defineEmits<{(event:'update:modelValue',value:unknown):void}>();
const row=inject(ROW_CONTEXT_KEY,null);
const source=computed(()=>({stypeId:'skillTypes',wtypeId:'weaponTypes',requiredWtypeId1:'weaponTypes',requiredWtypeId2:'weaponTypes',atypeId:'armorTypes',switchId:'switches'}[props.field.name]));
</script>
<template>
  <RmvaRefSelect
    :system-field="source"
    :model-value="Number(modelValue)"
    :allow-none="field.name !== 'stypeId'"
    :disabled="field.name==='switchId' && Number(row?.row.value.trigger)===0"
    @update:model-value="emit('update:modelValue',$event)"
  />
</template>
