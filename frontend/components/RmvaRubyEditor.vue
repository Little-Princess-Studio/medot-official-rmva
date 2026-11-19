<script setup lang="ts">
import { ref } from 'vue';
import RmvaRubyCode from './RmvaRubyCode.vue';

defineProps<{ modelValue: string; label: string }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const preview = ref<HTMLPreElement | null>(null);
function syncScroll(event: Event): void {
  if (!(event.target instanceof HTMLTextAreaElement) || !preview.value) return;
  preview.value.scrollTop = event.target.scrollTop;
  preview.value.scrollLeft = event.target.scrollLeft;
}
function input(event: Event): void {
  if (event.target instanceof HTMLTextAreaElement) emit('update:modelValue', event.target.value);
}
</script>

<template>
  <div class="ruby-editor">
    <pre
      ref="preview"
      aria-hidden="true"
    ><RmvaRubyCode :code="modelValue + '\n'" /></pre>
    <textarea
      :value="modelValue"
      :aria-label="label"
      spellcheck="false"
      wrap="off"
      @input="input"
      @scroll="syncScroll"
    />
  </div>
</template>

<style scoped>
.ruby-editor { position: relative; min-width: 0; height: 240px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); overflow: hidden; }
.ruby-editor:focus-within { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
.ruby-editor pre, .ruby-editor textarea { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 10px 12px; box-sizing: border-box; border: 0; font: 13px/1.6 ui-monospace, Consolas, monospace; tab-size: 2; white-space: pre; }
.ruby-editor pre { overflow: hidden; pointer-events: none; }
.ruby-editor textarea { overflow: auto; resize: none; background: transparent; color: transparent; caret-color: var(--medot-text-strong, #e6edf3); -webkit-text-fill-color: transparent; outline: none; }
.ruby-editor textarea::selection { background: #388bfd66; }
</style>
