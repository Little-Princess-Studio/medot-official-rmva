<script setup lang="ts">
import { computed } from 'vue';
import hljs from 'highlight.js/lib/core';
import ruby from 'highlight.js/lib/languages/ruby';

const props = defineProps<{ code: string }>();
const highlighter = hljs.newInstance();
highlighter.registerLanguage('ruby', ruby);
const tokens = computed(() => {
  const html = highlighter.highlight(props.code, { language: 'ruby' }).value;
  const document = new DOMParser().parseFromString(html, 'text/html');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const result: { text: string; classes: string }[] = [];
  while (walker.nextNode()) {
    result.push({ text: walker.currentNode.textContent ?? '', classes: walker.currentNode.parentElement?.className ?? '' });
  }
  return result;
});
</script>

<template>
  <code class="rmva-ruby-code"><span
    v-for="(token, index) in tokens"
    :key="index"
    :class="token.classes"
  >{{ token.text }}</span></code>
</template>

<style scoped>
.rmva-ruby-code { color: var(--medot-text-strong, #e6edf3); font-family: ui-monospace, Consolas, monospace; }
.rmva-ruby-code :deep(.hljs-keyword), .rmva-ruby-code :deep(.hljs-literal) { color: var(--medot-danger-text, #ff7b72); }
.rmva-ruby-code :deep(.hljs-string), .rmva-ruby-code :deep(.hljs-regexp) { color: var(--medot-code-string, #a5d6ff); }
.rmva-ruby-code :deep(.hljs-comment) { color: var(--medot-muted, #8b949e); }
.rmva-ruby-code :deep(.hljs-number), .rmva-ruby-code :deep(.hljs-symbol), .rmva-ruby-code :deep(.hljs-variable) { color: var(--medot-accent-bright, #79c0ff); }
.rmva-ruby-code :deep(.hljs-title), .rmva-ruby-code :deep(.hljs-built_in) { color: var(--medot-code-title, #d2a8ff); }
.rmva-ruby-code :deep(.hljs-type) { color: var(--medot-code-type, #ffa657); }
</style>
