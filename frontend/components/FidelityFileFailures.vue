<script setup lang="ts">
import type { FidelityFileResult } from '../verifier';

defineOptions({ name: 'FidelityFileFailures' });

const props = defineProps<{
  readonly files: readonly FidelityFileResult[];
}>();

const MAX_DIFF_LINES = 20;

function fileName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

function fileFailureLabel(file: FidelityFileResult): string {
  if (!file.written) return 'File was not written';
  if (!file.compared) return 'File was not compared';
  return 'Marshal diff detected';
}

function visibleDiffSummary(file: FidelityFileResult): readonly string[] {
  return file.diffSummary?.slice(0, MAX_DIFF_LINES) ?? [];
}

function hiddenDiffCount(file: FidelityFileResult): number {
  return Math.max(0, (file.diffSummary?.length ?? 0) - MAX_DIFF_LINES);
}
</script>

<template>
  <div
    data-fidelity-file-failures
    class="fidelity-file-failures"
  >
    <details
      v-for="file in props.files"
      :key="`${file.sourcePath}->${file.outputPath}`"
      class="fidelity-file-failure"
      data-fidelity-file-failure
      open
    >
      <summary>
        <span class="fidelity-file-name">{{ fileName(file.outputPath || file.sourcePath) }}</span>
        <span class="fidelity-file-status">{{ fileFailureLabel(file) }}</span>
      </summary>
      <dl class="fidelity-file-meta">
        <div>
          <dt>Source</dt>
          <dd>{{ file.sourcePath }}</dd>
        </div>
        <div>
          <dt>Output</dt>
          <dd>{{ file.outputPath }}</dd>
        </div>
      </dl>
      <div
        v-if="visibleDiffSummary(file).length > 0"
        data-fidelity-diff-summary
        class="fidelity-diff-summary"
      >
        <p class="fidelity-diff-heading">
          Diff summary: {{ file.diffSummary?.length ?? 0 }} {{ (file.diffSummary?.length ?? 0) === 1 ? 'entry' : 'entries' }}
        </p>
        <ol>
          <li
            v-for="line in visibleDiffSummary(file)"
            :key="line"
          >
            {{ line }}
          </li>
        </ol>
        <p
          v-if="hiddenDiffCount(file) > 0"
          class="fidelity-diff-more"
          data-fidelity-diff-truncated
        >
          {{ hiddenDiffCount(file) }} more diff {{ hiddenDiffCount(file) === 1 ? 'entry' : 'entries' }} hidden to keep this report readable.
        </p>
      </div>
      <p
        v-else-if="!file.marshalEqual"
        class="fidelity-diff-empty"
        data-fidelity-diff-empty
      >
        No diff summary was recorded for this marshal mismatch.
      </p>
    </details>
  </div>
</template>

<style scoped>
.fidelity-file-failures {
  display: grid;
  gap: 8px;
  margin-top: 8px;
}
.fidelity-file-failure {
  border: 1px solid rgb(var(--medot-warning-bright-rgb, 242 173 72) / 0.28);
  border-radius: var(--ui-radius, 0px);
  background: rgb(var(--medot-warning-bright-rgb, 242 173 72) / 0.08);
}
.fidelity-file-failure summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
  padding: 8px 10px;
  cursor: pointer;
}
.fidelity-file-name {
  color: var(--medot-text-strong, #e6edf3);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-weight: 600;
}
.fidelity-file-status {
  color: var(--medot-warning-bright, #f2ad48);
  font-size: 12px;
}
.fidelity-file-meta {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0 10px 8px;
}
.fidelity-file-meta div {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr);
  gap: 8px;
}
.fidelity-file-meta dt {
  color: var(--medot-muted, #8b949e);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}
.fidelity-file-meta dd {
  margin: 0;
  color: var(--medot-text, #c9d1d9);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.fidelity-diff-summary {
  max-height: 180px;
  margin: 0 10px 10px;
  padding: 8px 10px;
  overflow: auto;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  color: var(--medot-text, #c9d1d9);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}
.fidelity-diff-heading,
.fidelity-diff-more,
.fidelity-diff-empty {
  margin: 0 0 6px;
  color: var(--medot-muted, #8b949e);
}
.fidelity-diff-summary ol {
  margin: 0;
  padding-left: 18px;
}
.fidelity-diff-summary li {
  overflow-wrap: anywhere;
}
.fidelity-diff-empty {
  padding: 0 10px 10px;
}
</style>
