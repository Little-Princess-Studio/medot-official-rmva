<script setup lang="ts">
// allow: SIZE_OK — Vue SFC co-locates bilingual RTP copy, async validation state machine, template markup, and scoped dark-theme styles per scope contract.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { i18n } from '@core/i18n';
import { isWindows } from '@core/utils/path';
import {
  browseRmvaRtpDirectory,
  detectRmvaRtp,
  validateRmvaRtpPath
} from '../rtpResolver';
import RmvaDefaultProjectOptions from './RmvaDefaultProjectOptions.vue';
import RmvaNativeCreationOptions from './RmvaNativeCreationOptions.vue';

defineOptions({ name: 'RmvaCreationOptions' });

export interface RmvaCreationSourceProp {
  readonly id: string;
  readonly path?: string;
}

const props = defineProps<{
  readonly source: RmvaCreationSourceProp;
  readonly backendEngineId?: string | null;
}>();

const emit = defineEmits<{
  change: [options: Readonly<Record<string, unknown>>, ready: boolean];
}>();

type StatusState =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'detecting' }
  | { readonly kind: 'validating' }
  | { readonly kind: 'found'; readonly rtpPath: string }
  | { readonly kind: 'valid'; readonly rtpPath: string }
  | { readonly kind: 'self-contained' }
  | { readonly kind: 'missing'; readonly rtpName: string }
  | { readonly kind: 'invalid' };

const COPY = {
  'zh-CN': {
    label: 'RTP 路径',
    placeholder: '选择或输入包含 Graphics/Tilesets 的 RTP 文件夹',
    placeholderSelfContained: '可选：覆盖外部 RTP 文件夹（留空则无需外部 RTP）',
    browse: '浏览…',
    rescan: '重新扫描',
    waiting: '请先选择源工程目录，随后将自动检测 RTP 配置。',
    detecting: '正在自动检测 RPG Maker VX Ace RTP…',
    validating: '正在验证所选 RTP 文件夹…',
    found: '已自动检测到有效的 RPG Maker VX Ace RTP。',
    valid: 'RTP 路径有效（已找到 Graphics/Tilesets 图像）。',
    selfContained: '该工程未声明 RTP，无需指定 RTP 安装路径。',
    missing: (name: string) => `未找到已安装的 RTP（${name}）。请浏览或输入包含 Graphics/Tilesets 的文件夹。`,
    invalid: '无效的 RTP 路径：该目录必须包含带有图像文件的 Graphics/Tilesets。'
  },
  en: {
    label: 'RTP path',
    placeholder: 'Choose or type the RTP folder containing Graphics/Tilesets',
    placeholderSelfContained: 'Optional external RTP override (leave empty for self-contained import)',
    browse: 'Browse…',
    rescan: 'Rescan',
    waiting: 'Select a source game folder first to inspect its RTP configuration.',
    detecting: 'Scanning for RPG Maker VX Ace RTP…',
    validating: 'Validating RTP folder…',
    found: 'Detected a valid RPG Maker VX Ace RTP installation.',
    valid: 'Valid RTP folder (Graphics/Tilesets images found).',
    selfContained: 'This game declares no RTP. No RTP installation path is needed.',
    missing: (name: string) => `RTP "${name}" was not found automatically. Browse or enter a folder containing Graphics/Tilesets.`,
    invalid: 'Invalid RTP path: folder must contain Graphics/Tilesets with image files.'
  }
} as const;

const copy = computed(() => (i18n.global.locale.value === 'zh-CN' ? COPY['zh-CN'] : COPY.en));

const rtpInput = ref('');
const useRtp = ref(true);
function changeRtpUsage(event: Event): void {
  useRtp.value = event.target instanceof HTMLInputElement && event.target.checked;
  if (useRtp.value) void runAutomaticScan();
  else { requestSequence++; publishState({ kind: 'self-contained' }, null, true); }
}
const status = ref<StatusState>({ kind: 'detecting' });
const isSelfContainedSource = ref(false);
const detectedRtpName = ref('RPGVXAce');
const isBrowsing = ref(false);
const currentRtpPath = ref<string | null>(null);
const rtpReady = ref(false);
const isWindowsHost = computed(() => isWindows());
const installationPath = ref<string | null>(null);
const installationReady = ref(false);
const nativeOptions = ref<Readonly<Record<string, unknown>>>({ nativeRuntime: isWindows() });
const nativeReady = ref(!isWindows());

const isNewSource = computed(() => props.source.id === 'new');

let requestSequence = 0;
let alive = true;

onBeforeUnmount(() => {
  alive = false;
  requestSequence += 1;
});

function emitCombinedState(): void {
  if (isNewSource.value) {
    const ready = rtpReady.value && installationReady.value && installationPath.value !== null && nativeReady.value;
    emit(
      'change',
      {
        rtpPath: currentRtpPath.value,
        installationPath: installationPath.value,
        ...nativeOptions.value
      },
      ready
    );
    return;
  }

  emit('change', { rtpPath: currentRtpPath.value }, rtpReady.value);
}

function publishState(nextStatus: StatusState, nextRtpPath: string | null, ready: boolean): void {
  status.value = nextStatus;
  currentRtpPath.value = nextRtpPath;
  rtpReady.value = ready;
  emitCombinedState();
}

function handleInstallationChange(nextInstallationPath: string | null, ready: boolean): void {
  installationPath.value = nextInstallationPath;
  installationReady.value = ready;
  emitCombinedState();
}

function handleNativeChange(options: Readonly<Record<string, unknown>>, ready: boolean): void {
  nativeOptions.value = options;
  nativeReady.value = ready;
  emitCombinedState();
}

const isWaitingForImportSource = computed(
  () => props.source.id === 'import' && (props.source.path === undefined || props.source.path.trim().length === 0)
);

const isBusy = computed(
  () => isBrowsing.value || status.value.kind === 'detecting' || status.value.kind === 'validating'
);

function assertNever(value: never): never {
  throw new Error(`Unhandled RMVA RTP status: ${JSON.stringify(value)}`);
}

const statusMessage = computed<string>(() => {
  const current = status.value;
  switch (current.kind) {
    case 'waiting':
      return copy.value.waiting;
    case 'detecting':
      return copy.value.detecting;
    case 'validating':
      return copy.value.validating;
    case 'found':
      return copy.value.found;
    case 'valid':
      return copy.value.valid;
    case 'self-contained':
      return copy.value.selfContained;
    case 'missing':
      return copy.value.missing(current.rtpName);
    case 'invalid':
      return copy.value.invalid;
    default:
      return assertNever(current);
  }
});

const statusTone = computed<'neutral' | 'ok' | 'warn' | 'error'>(() => {
  const current = status.value;
  switch (current.kind) {
    case 'waiting':
    case 'detecting':
    case 'validating':
      return 'neutral';
    case 'found':
    case 'valid':
    case 'self-contained':
      return 'ok';
    case 'missing':
      return 'warn';
    case 'invalid':
      return 'error';
    default:
      return assertNever(current);
  }
});

async function runAutomaticScan(): Promise<void> {
  const token = ++requestSequence;
  isSelfContainedSource.value = false;
  if (isNewSource.value && !useRtp.value) {
    publishState({ kind: 'self-contained' }, null, true);
    return;
  }

  if (props.source.id === 'import') {
    const trimmedSource = props.source.path?.trim() ?? '';
    if (trimmedSource.length === 0) {
      rtpInput.value = '';
      publishState({ kind: 'waiting' }, null, false);
      return;
    }
    publishState({ kind: 'detecting' }, null, false);
    const detection = await detectRmvaRtp(trimmedSource);
    if (!alive || token !== requestSequence) return;
    applyDetection(detection);
    return;
  }

  publishState({ kind: 'detecting' }, null, false);
  const detection = await detectRmvaRtp();
  if (!alive || token !== requestSequence) return;
  applyDetection(detection);
}

function applyDetection(detection: Awaited<ReturnType<typeof detectRmvaRtp>>): void {
  switch (detection.kind) {
    case 'found':
      isSelfContainedSource.value = false;
      detectedRtpName.value = detection.rtpName;
      rtpInput.value = detection.rtpPath;
      publishState({ kind: 'found', rtpPath: detection.rtpPath }, detection.rtpPath, true);
      return;
    case 'self-contained':
      isSelfContainedSource.value = true;
      rtpInput.value = '';
      publishState({ kind: 'self-contained' }, null, true);
      return;
    case 'missing':
      isSelfContainedSource.value = false;
      detectedRtpName.value = detection.rtpName;
      rtpInput.value = '';
      publishState({ kind: 'missing', rtpName: detection.rtpName }, null, false);
      return;
    default:
      assertNever(detection);
  }
}

async function validateTypedInput(rawValue: string, normalizeField: boolean): Promise<void> {
  rtpInput.value = rawValue;
  const trimmed = rawValue.trim();

  if (trimmed.length === 0) {
    requestSequence += 1;
    if (isWaitingForImportSource.value) {
      publishState({ kind: 'waiting' }, null, false);
      return;
    }
    if (isSelfContainedSource.value) {
      publishState({ kind: 'self-contained' }, null, true);
      return;
    }
    publishState({ kind: 'missing', rtpName: detectedRtpName.value }, null, false);
    return;
  }

  const token = ++requestSequence;
  publishState({ kind: 'validating' }, null, false);
  const validation = await validateRmvaRtpPath(trimmed);
  if (!alive || token !== requestSequence) return;

  if (validation.valid) {
    if (normalizeField) {
      rtpInput.value = validation.rtpPath;
    }
    publishState({ kind: 'valid', rtpPath: validation.rtpPath }, validation.rtpPath, true);
    return;
  }

  publishState({ kind: 'invalid' }, null, false);
}

function handleInput(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  void validateTypedInput(event.target.value, false);
}

function handleChange(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  void validateTypedInput(event.target.value, true);
}

async function handleBrowse(): Promise<void> {
  if (isBrowsing.value) return;
  isBrowsing.value = true;
  try {
    const selected = await browseRmvaRtpDirectory();
    if (!alive || selected === null) return;
    await validateTypedInput(selected, true);
  } finally {
    if (alive) {
      isBrowsing.value = false;
    }
  }
}

function handleRescan(): void {
  void runAutomaticScan();
}

watch(
  () => [props.source.id, props.source.path ?? ''] as const,
  ([sourceId]) => {
    if (sourceId !== 'new') {
      installationPath.value = null;
      installationReady.value = false;
    }
    void runAutomaticScan();
  },
  { immediate: true }
);
</script>

<template>
  <div
    class="rmva-creation-options"
    data-testid="rmva-creation-options"
  >
    <RmvaDefaultProjectOptions
      v-if="isNewSource"
      @change="handleInstallationChange"
    />
    <RmvaNativeCreationOptions
      v-if="isNewSource && isWindowsHost"
      :installation-path="installationPath"
      @change="handleNativeChange"
    />

    <div class="rmva-creation-options__rtp-group">
      <label v-if="isNewSource">
        <input
          data-testid="rmva-use-rtp"
          type="checkbox"
          :checked="useRtp"
          @change="changeRtpUsage"
        >{{ i18n.global.locale.value === 'zh-CN' ? '使用 RTP' : 'Use RTP' }}
      </label>
      <div
        v-if="!isSelfContainedSource && (!isNewSource || useRtp)"
        class="rmva-creation-options__header"
      >
        <label
          class="rmva-creation-options__label"
          for="rmva-creation-rtp-path"
        >
          {{ copy.label }}
        </label>
        <div class="rmva-creation-options__actions">
          <button
            type="button"
            class="rmva-creation-options__button"
            data-testid="rmva-rtp-browse"
            :disabled="isBrowsing || isWaitingForImportSource"
            @click="handleBrowse"
          >
            {{ copy.browse }}
          </button>
          <button
            type="button"
            class="rmva-creation-options__button"
            data-testid="rmva-rtp-rescan"
            :disabled="isBusy || isWaitingForImportSource"
            @click="handleRescan"
          >
            {{ copy.rescan }}
          </button>
        </div>
      </div>

      <input
        v-if="!isSelfContainedSource && (!isNewSource || useRtp)"
        id="rmva-creation-rtp-path"
        type="text"
        class="rmva-creation-options__input"
        :class="`rmva-creation-options__input--${statusTone}`"
        data-testid="rmva-rtp-input"
        :value="rtpInput"
        :placeholder="isSelfContainedSource ? copy.placeholderSelfContained : copy.placeholder"
        :disabled="isWaitingForImportSource"
        :aria-invalid="status.kind === 'invalid' || status.kind === 'missing' ? 'true' : undefined"
        aria-describedby="rmva-creation-rtp-status"
        spellcheck="false"
        autocomplete="off"
        @input="handleInput"
        @change="handleChange"
      >

      <p
        id="rmva-creation-rtp-status"
        class="rmva-creation-options__status"
        :class="`rmva-creation-options__status--${statusTone}`"
        :data-status="status.kind"
        data-testid="rmva-rtp-status"
        role="status"
        aria-live="polite"
      >
        {{ statusMessage }}
      </p>
      <p
        v-if="backendEngineId === 'godot-rmva'"
        class="rmva-creation-options__status rmva-creation-options__status--neutral"
      >
        {{ i18n.global.locale.value === 'zh-CN' ? 'RGSS-Godot 运行时由此模板自带。运行游戏时仅需配置 Godot .NET 引擎可执行文件。' : 'This template includes the RGSS-Godot runtime. Only the Godot .NET engine executable needs to be configured to run the game.' }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.rmva-creation-options {
  --rmva-rtp-bg-deep: var(--bg-primary, var(--medot-canvas, #0d1117));
  --rmva-rtp-bg-surface: var(--bg-secondary, var(--medot-surface, #161b22));
  --rmva-rtp-bg-raised: var(--bg-tertiary, var(--medot-raised, #21262d));
  --rmva-rtp-bg-hover: var(--bg-hover, var(--medot-border, #30363d));
  --rmva-rtp-border: var(--border-color, var(--medot-border, #30363d));
  --rmva-rtp-text-primary: var(--text-primary, var(--medot-text-strong, #e6edf3));
  --rmva-rtp-text-secondary: var(--text-secondary, var(--medot-text, #c9d1d9));
  --rmva-rtp-text-muted: var(--text-muted, var(--medot-muted, #8b949e));
  --rmva-rtp-accent: var(--accent-color, var(--medot-accent, #58a6ff));
  --rmva-rtp-selection: rgb(var(--medot-accent-rgb, 88 166 255) / 0.28);
  --rmva-rtp-success: var(--success-color, var(--medot-success, #3fb950));
  --rmva-rtp-warning: var(--warning-color, var(--medot-warning, #d29922));
  --rmva-rtp-error: var(--error-color, var(--medot-danger, #f85149));
  --rmva-rtp-radius-sm: var(--ui-radius, 0px);
  --rmva-rtp-space-xs: var(--space-xs, 4px);
  --rmva-rtp-space-sm: var(--space-sm, 8px);
  --rmva-rtp-space-md: var(--space-md, 12px);
  --rmva-rtp-space-lg: var(--space-lg, 16px);

  display: grid;
  gap: var(--rmva-rtp-space-lg);
  margin-top: var(--rmva-rtp-space-lg);
  padding: var(--rmva-rtp-space-md);
  background: var(--rmva-rtp-bg-surface);
  border: 1px solid var(--rmva-rtp-border);
  border-radius: var(--rmva-rtp-radius-sm);
}

.rmva-creation-options ::selection {
  background: var(--rmva-rtp-selection);
  color: var(--rmva-rtp-text-primary);
}

.rmva-creation-options__rtp-group {
  display: grid;
  gap: var(--rmva-rtp-space-sm);
}

.rmva-creation-options__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--rmva-rtp-space-sm);
}

.rmva-creation-options__label {
  color: var(--rmva-rtp-text-primary);
  font-size: 14px;
  font-weight: 600;
}

.rmva-creation-options__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--rmva-rtp-space-sm);
}

.rmva-creation-options__button {
  min-height: 44px;
  padding: var(--rmva-rtp-space-xs) var(--rmva-rtp-space-md);
  color: var(--rmva-rtp-text-secondary);
  background: var(--rmva-rtp-bg-raised);
  border: 1px solid var(--rmva-rtp-border);
  border-radius: var(--rmva-rtp-radius-sm);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.rmva-creation-options__button:hover:not(:disabled),
.rmva-creation-options__button:focus-visible {
  color: var(--rmva-rtp-text-primary);
  background: var(--rmva-rtp-bg-hover);
  border-color: var(--rmva-rtp-accent);
  outline: none;
}

.rmva-creation-options__button:active:not(:disabled) {
  background: var(--rmva-rtp-bg-deep);
}

.rmva-creation-options__button:focus-visible {
  outline: 2px solid var(--rmva-rtp-accent);
  outline-offset: 2px;
}

.rmva-creation-options__button:disabled {
  color: var(--rmva-rtp-text-muted);
  cursor: not-allowed;
  opacity: 0.6;
}

.rmva-creation-options__input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  box-sizing: border-box;
  padding: var(--rmva-rtp-space-sm) var(--rmva-rtp-space-md);
  color: var(--rmva-rtp-text-primary);
  background: var(--rmva-rtp-bg-deep);
  border: 1px solid var(--rmva-rtp-border);
  border-radius: var(--rmva-rtp-radius-sm);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 14px;
  caret-color: var(--rmva-rtp-accent);
  transition: border-color 0.16s ease;
}

.rmva-creation-options__input::placeholder {
  color: var(--rmva-rtp-text-muted);
  font-family: inherit;
}

.rmva-creation-options__input:focus-visible {
  border-color: var(--rmva-rtp-accent);
  outline: 2px solid var(--rmva-rtp-accent);
  outline-offset: 2px;
}

.rmva-creation-options__input:disabled {
  color: var(--rmva-rtp-text-muted);
  cursor: not-allowed;
  opacity: 0.65;
}

.rmva-creation-options__input--warn {
  border-color: var(--rmva-rtp-warning);
}

.rmva-creation-options__input--error {
  border-color: var(--rmva-rtp-error);
}

.rmva-creation-options__status {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  user-select: text;
}

.rmva-creation-options__status--neutral {
  color: var(--rmva-rtp-text-muted);
}

.rmva-creation-options__status--ok {
  color: var(--rmva-rtp-success);
}

.rmva-creation-options__status--warn {
  color: var(--rmva-rtp-warning);
}

.rmva-creation-options__status--error {
  color: var(--rmva-rtp-error);
}

@media (prefers-reduced-motion: reduce) {
  .rmva-creation-options__button,
  .rmva-creation-options__input {
    transition: none;
  }
}
</style>
