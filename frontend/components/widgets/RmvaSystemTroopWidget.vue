<script setup lang="ts">
import type { FieldSchema } from '@core/schema/types';
import RmvaRefSelect from './RmvaRefSelect.vue';
import RmvaBattleTestButton from '../RmvaBattleTestButton.vue';
defineProps<{ field: FieldSchema; modelValue: unknown }>();
const emit = defineEmits<{ (event:'update:modelValue',value:unknown):void }>();
</script>
<template>
  <RmvaRefSelect
    table="troops"
    :model-value="Number(modelValue)"
    @update:model-value="emit('update:modelValue', Number($event))"
  />
  <RmvaBattleTestButton :troop-id="Number(modelValue)" />
</template>
