<script setup lang="ts">
import type { FieldSchema } from '@core/schema/types';
import RmvaCommandObject from '../RmvaCommandObject.vue';
defineProps<{ field: FieldSchema; modelValue: unknown }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: unknown): void }>();
</script>
<template>
  <div class="rmva-system-widget">
    <RmvaCommandObject
      kind="tone"
      :model-value="modelValue"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
