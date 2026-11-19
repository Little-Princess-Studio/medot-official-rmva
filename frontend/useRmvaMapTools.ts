import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useRmvaMapTools = defineStore('rmva-map-tools', () => {
  const placePlayerStart = ref(false);
  const regionId = ref(1);
  return { placePlayerStart, regionId };
});
