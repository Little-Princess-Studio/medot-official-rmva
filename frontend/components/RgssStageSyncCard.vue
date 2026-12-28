<template>
  <div class="rgss-stage-sync-card">
    <div class="rgss-stage-sync-head">
      <span class="rgss-stage-sync-title">RGSS3 过场脚本同步</span>
      <span class="rgss-stage-sync-badge">RMVA Plugin</span>
    </div>
    <p class="rgss-stage-sync-hint">
      将当前舞台的路径折点、锚点与前景遮挡矩形（含 <code>threshold_y</code>）导出为可直接粘入 RGSS3 过场脚本的 Ruby 常量模块。
    </p>
    <div class="rgss-stage-sync-actions">
      <button type="button" class="rgss-stage-sync-btn" :disabled="!rubySnippet" @click="copySnippet">
        {{ copied ? '已复制 Ruby 常量' : '复制 Ruby 常量' }}
      </button>
      <button type="button" class="rgss-stage-sync-btn" :disabled="!rubySnippet" @click="showPreview = !showPreview">
        {{ showPreview ? '收起预览' : '预览 Ruby' }}
      </button>
    </div>
    <pre v-if="showPreview && rubySnippet" class="rgss-stage-sync-code">{{ rubySnippet }}</pre>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { exportRubyStageConstants, type StageDocumentLike } from '../stage/exportRubyStageConstants';

const props = defineProps<{
  stage?: {
    readonly doc: StageDocumentLike | null;
    readonly selectedEntityId?: string | null;
  };
}>();

const showPreview = ref(false);
const copied = ref(false);

const rubySnippet = computed(() => {
  const doc = props.stage?.doc;
  if (!doc) return '';
  return exportRubyStageConstants(doc);
});

async function copySnippet(): Promise<void> {
  if (!rubySnippet.value) return;
  try {
    await navigator.clipboard?.writeText(rubySnippet.value);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1600);
  } catch {
    showPreview.value = true;
  }
}
</script>

<style scoped>
.rgss-stage-sync-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px 10px;
  border: 1px solid var(--medot-border-default);
  background: var(--medot-surface-alt);
  border-radius: var(--ui-radius);
}

.rgss-stage-sync-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 5px;
  border-bottom: 1px solid var(--medot-border-subtle);
}

.rgss-stage-sync-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--medot-heading);
}

.rgss-stage-sync-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border: 1px solid var(--medot-purple);
  color: var(--medot-purple);
  background: rgb(var(--medot-purple-rgb) / 0.14);
  border-radius: var(--ui-radius);
}

.rgss-stage-sync-hint {
  margin: 0;
  font-size: 11px;
  color: var(--medot-text-muted);
  line-height: 1.4;
}

.rgss-stage-sync-actions {
  display: flex;
  gap: 6px;
}

.rgss-stage-sync-btn {
  flex: 1;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--medot-border-default);
  background: var(--medot-bg-surface-muted);
  color: var(--medot-text-primary);
  font-size: 11px;
  cursor: pointer;
  border-radius: var(--ui-radius);
}

.rgss-stage-sync-btn:hover:not(:disabled) {
  background: var(--medot-hover-alt);
  border-color: var(--medot-border-strong);
}

.rgss-stage-sync-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rgss-stage-sync-code {
  margin: 0;
  padding: 8px;
  max-height: 180px;
  overflow: auto;
  border: 1px solid var(--medot-border-default);
  background: var(--medot-recessed);
  color: var(--medot-code-string);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10px;
  line-height: 1.45;
  border-radius: var(--ui-radius);
}
</style>
