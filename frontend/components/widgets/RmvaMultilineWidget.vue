<script setup lang="ts">
import type { FieldSchema } from '@core/schema/types';
defineProps<{field:FieldSchema;modelValue:unknown}>();
const emit=defineEmits<{(event:'update:modelValue',value:unknown):void}>();
function input(event:Event):void{if(event.target instanceof HTMLTextAreaElement)emit('update:modelValue',event.target.value);}
</script>
<template>
  <textarea
    :value="String(modelValue??'')"
    :aria-label="field.label"
    rows="5"
    @input="input"
  />
</template>
<style scoped>textarea{width:100%;box-sizing:border-box;padding:8px;resize:vertical;border:1px solid #30363d;border-radius: var(--ui-radius, 0px);background:#0d1117;color:#c9d1d9;font:inherit;}</style>
