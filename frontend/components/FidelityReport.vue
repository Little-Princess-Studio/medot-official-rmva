<script setup lang="ts">
import { computed } from 'vue';
import type { FidelityResult } from '../verifier';
import FidelityFileFailures from './FidelityFileFailures.vue';

defineOptions({ name: 'FidelityReport' });

const props = defineProps<{ result: FidelityResult }>();

defineEmits<{ close: [] }>();

const expectedFileCountFailed = computed(() => props.result.filesExpected <= 0);
const filesWrittenFailed = computed(() => props.result.filesWritten !== props.result.filesExpected);
const filesComparedFailed = computed(() => props.result.filesCompared !== props.result.filesExpected);
const failedFiles = computed(() =>
  props.result.fileResults.filter((file) => !file.written || !file.compared || !file.marshalEqual)
);
const hasDroppedFields = computed(() => props.result.droppedFields.length > 0);
const hasUnsupportedFields = computed(() => props.result.unsupportedFields.length > 0);
const hasWarningReasons = computed(() =>
  expectedFileCountFailed.value ||
  filesWrittenFailed.value ||
  filesComparedFailed.value ||
  failedFiles.value.length > 0 ||
  hasDroppedFields.value ||
  hasUnsupportedFields.value
);
</script>

<template>
  <div
    data-rmva-fidelity-report
    class="fidelity-report"
  >
    <button
      type="button"
      class="fidelity-report__close"
      @click="$emit('close')"
    >
      ×
    </button>
    <h3 class="fidelity-title">
      Export Fidelity Report
    </h3>
    <p class="fidelity-row">
      Mapped fields: <strong data-fidelity-mapped>{{ props.result.mappedFields.length }}</strong>
    </p>
    <p class="fidelity-row">
      Opaque pass-through: <strong data-fidelity-opaque>{{ props.result.preservedOpaqueFields.length }}</strong>
    </p>
    <p class="fidelity-row">
      Dropped fields: <strong data-fidelity-dropped>{{ props.result.droppedFields.length }}</strong>
    </p>
    <p class="fidelity-row">
      Files written: <strong data-fidelity-files>{{ props.result.filesWritten }}</strong>
    </p>
    <p class="fidelity-row">
      Files compared: <strong data-fidelity-compared>{{ props.result.filesCompared }}</strong>
    </p>
    <p
      class="fidelity-row"
      data-fidelity-roundtrip
      :class="props.result.roundTripEqual ? 'is-ok' : 'is-warn'"
    >
      Round-trip: {{ props.result.roundTripEqual ? 'OK' : 'Warning' }}
    </p>
    <p
      class="fidelity-row fidelity-summary"
      data-fidelity-roundtrip-summary
      :class="props.result.roundTripEqual ? 'fidelity-ok' : 'fidelity-warn'"
    >
      {{ props.result.roundTripEqual
        ? 'Export round-trip matched every expected file and is safe to open in RPG Maker VX Ace.'
        : 'Export is not safe to open in RPG Maker VX Ace until the warning reasons below are resolved.' }}
    </p>
    <p
      v-if="props.result.roundTripEqual && props.result.droppedFields.length === 0"
      data-fidelity-no-dropped
      class="fidelity-row fidelity-ok"
    >
      No fields dropped.
    </p>
    <section
      v-if="!props.result.roundTripEqual"
      data-fidelity-warning-reasons
      class="fidelity-warning-reasons"
    >
      <h4 class="fidelity-section-title">
        Warning reasons
      </h4>
      <ul class="fidelity-reason-list">
        <li
          v-if="expectedFileCountFailed"
          data-fidelity-expected-files-warning
        >
          No source files were expected, so round-trip verification could not prove an export.
        </li>
        <li
          v-if="filesWrittenFailed"
          data-fidelity-written-warning
        >
          Files written mismatch: wrote {{ props.result.filesWritten }} of {{ props.result.filesExpected }} expected files.
        </li>
        <li
          v-if="filesComparedFailed"
          data-fidelity-compared-warning
        >
          Files compared mismatch: compared {{ props.result.filesCompared }} of {{ props.result.filesExpected }} expected files.
        </li>
        <li
          v-if="failedFiles.length > 0"
          data-fidelity-file-warning
        >
          {{ failedFiles.length }} {{ failedFiles.length === 1 ? 'file did' : 'files did' }} not round-trip cleanly.
        </li>
        <li
          v-if="hasDroppedFields"
          data-fidelity-dropped-warning
        >
          Dropped fields: {{ props.result.droppedFields.length }} {{ props.result.droppedFields.length === 1 ? 'field was' : 'fields were' }} removed.
        </li>
        <li
          v-if="hasUnsupportedFields"
          data-fidelity-unsupported-warning
        >
          Unsupported fields: {{ props.result.unsupportedFields.length }} unsupported RMVA data {{ props.result.unsupportedFields.length === 1 ? 'path was' : 'paths were' }} not exported.
        </li>
        <li
          v-if="!hasWarningReasons"
          data-fidelity-unknown-warning
        >
          Round-trip verification reported a warning without a recorded reason.
        </li>
      </ul>

      <ul
        v-if="hasDroppedFields"
        data-fidelity-dropped-list
        class="fidelity-dropped-list"
      >
        <li
          v-for="field in props.result.droppedFields"
          :key="field"
        >
          {{ field }}
        </li>
      </ul>

      <ul
        v-if="hasUnsupportedFields"
        data-fidelity-unsupported-list
        class="fidelity-dropped-list"
      >
        <li
          v-for="field in props.result.unsupportedFields"
          :key="field"
        >
          {{ field }}
        </li>
      </ul>

      <FidelityFileFailures
        v-if="failedFiles.length > 0"
        :files="failedFiles"
      />
    </section>
  </div>
</template>

<style scoped>
.fidelity-report {
  position: relative;
  background: var(--medot-surface, #161b22);
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  padding: 12px 16px;
  color: var(--medot-text, #c9d1d9);
  font-size: 13px;
}
.fidelity-title {
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 8px;
  color: var(--medot-text-strong, #e6edf3);
}
.fidelity-report__close {
  position: absolute;
  right: 8px;
  top: 6px;
  border: 0;
  background: transparent;
  color: var(--medot-text, #c9d1d9);
  cursor: pointer;
}
.fidelity-row {
  margin: 4px 0;
}
.fidelity-summary {
  line-height: 1.45;
}
.fidelity-dropped {
  color: var(--medot-danger, #f85149);
}
.fidelity-ok {
  color: var(--medot-success, #3fb950);
}
.fidelity-warn {
  color: var(--medot-warning-bright, #f2ad48);
}
.fidelity-warning-reasons {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--medot-border, #30363d);
}
.fidelity-section-title {
  margin: 0 0 6px;
  color: var(--medot-warning-bright, #f2ad48);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.fidelity-reason-list {
  margin: 4px 0 8px;
  padding-left: 18px;
  color: var(--medot-text, #c9d1d9);
}
.fidelity-dropped-list {
  margin: 4px 0 8px;
  padding-left: 18px;
}
.is-ok {
  color: var(--medot-success, #3fb950);
}
.is-warn {
  color: var(--medot-danger, #f85149);
}
</style>
