<script setup lang="ts">
// allow: SIZE_OK — Vue SFC co-locates bilingual copy, default-project file verification, template markup, and scoped dark-theme styles per scope contract.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { i18n } from '@core/i18n';
import { openDirectoryDialog } from '@core/services/dialogSystem';
import { isWindows, normalizePath } from '@core/utils/path';
import { RMVA_DATABASE_FILES } from '../importer';
import { readRmvaDefaultProject, type RmvaDefaultProject } from '../templateBridge';

defineOptions({ name: 'RmvaDefaultProjectOptions' });

const emit = defineEmits<{
  change: [installationPath: string | null, ready: boolean];
}>();

const REQUIRED_DEFAULT_FILES: readonly string[] = [
  ...RMVA_DATABASE_FILES.map((file) => file.path.slice(5)),
  'MapInfos.rvdata2',
  'Map001.rvdata2',
  'Scripts.rvdata2'
];

type InstallationStatus =
  | { readonly kind: 'detecting' }
  | { readonly kind: 'manual-required' }
  | { readonly kind: 'editing' }
  | { readonly kind: 'validating' }
  | { readonly kind: 'found'; readonly installationPath: string }
  | { readonly kind: 'valid'; readonly installationPath: string }
  | { readonly kind: 'error'; readonly detail: string };

const COPY = {
  'zh-CN': {
    label: 'RPG Maker VX Ace 安装路径',
    placeholder: '选择或输入本地安装的 RPG Maker VX Ace 编辑器目录',
    browse: '浏览…',
    rescan: '重新检测',
    dialogTitle: '选择本地安装的 RPG Maker VX Ace 编辑器目录',
    detecting: '正在自动检测本地安装的 RPG Maker VX Ace 默认工程…',
    manualRequiredNonWindows:
      'macOS / Linux 无法通过 Windows 注册表自动检测。请选择从已购正版（Steam / rpgmakerweb.com）拷贝的便携版 RPG Maker VX Ace 目录，或改用「导入已有工程」。',
    manualRequiredWindows:
      '未自动检测到本地安装的 RPG Maker VX Ace（可前往 Steam 或 rpgmakerweb.com 获取正版）。请手动浏览选择安装目录，或改用「导入已有工程」。',
    editing: '输入完成后离开输入框以验证安装目录。',
    validating: '正在验证所选 RPG Maker VX Ace 安装目录…',
    found: '已从本地安装的编辑器读取原始默认脚本与数据库数据（完整 16 个文件）。',
    valid: '安装路径有效：已从本地安装的编辑器读取原始默认脚本与数据库数据（完整 16 个文件）。',
    emptyError: '请指定本地安装的 RPG Maker VX Ace 编辑器目录以读取原始默认脚本与数据。',
    incompleteError: (missing: readonly string[]) =>
      `所选安装目录缺少完整的默认工程数据文件（需包含全部 16 个文件，缺少：${missing.join('、')}）。`,
    emptyFileError: (empty: readonly string[]) =>
      `所选安装目录中的默认工程文件为空或损坏：${empty.join('、')}。`,
    readFailedFallback: '未找到有效的本地 RPG Maker VX Ace 安装，无法创建默认工程。'
  },
  en: {
    label: 'RPG Maker VX Ace installation path',
    placeholder: 'Choose or type your local RPG Maker VX Ace editor folder',
    browse: 'Browse…',
    rescan: 'Rescan',
    dialogTitle: 'Select your local RPG Maker VX Ace installation folder',
    detecting: 'Scanning for local RPG Maker VX Ace default project…',
    manualRequiredNonWindows:
      'Automatic Windows registry detection is unavailable on macOS/Linux. Choose a portable RPG Maker VX Ace folder from your licensed copy (Steam / rpgmakerweb.com), or switch to "Import existing game".',
    manualRequiredWindows:
      'No local RPG Maker VX Ace installation was detected automatically (available via Steam or rpgmakerweb.com). Browse for your installation folder, or switch to "Import existing game".',
    editing: 'Finish editing the folder path to validate this installation.',
    validating: 'Validating RPG Maker VX Ace installation folder…',
    found: 'Loaded original default scripts and database data from the locally installed editor (all 16 files).',
    valid: 'Valid installation folder: loaded original default scripts and database data from the locally installed editor (all 16 files).',
    emptyError: 'Enter or choose a local RPG Maker VX Ace installation folder to load the original default scripts and data.',
    incompleteError: (missing: readonly string[]) =>
      `Selected installation is missing required default project files (all 16 files required; missing: ${missing.join(', ')}).`,
    emptyFileError: (empty: readonly string[]) =>
      `Default project files in the selected installation are empty or unreadable: ${empty.join(', ')}.`,
    readFailedFallback: 'Could not read a complete default project from a local RPG Maker VX Ace installation.'
  }
} as const;

const copy = computed(() => (i18n.global.locale.value === 'zh-CN' ? COPY['zh-CN'] : COPY.en));

const installationInput = ref('');
const status = ref<InstallationStatus>({ kind: 'detecting' });
const isBrowsing = ref(false);
const confirmedPath = ref<string | null>(null);

let requestSequence = 0;
let alive = true;

onBeforeUnmount(() => {
  alive = false;
  requestSequence += 1;
});

function assertNever(value: never): never {
  throw new Error(`Unhandled RMVA installation status: ${JSON.stringify(value)}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractErrorMessage(failure: unknown, fallback: string): string {
  if (failure instanceof Error) {
    const trimmed = failure.message.trim();
    return trimmed.length > 0 ? trimmed : fallback;
  }
  if (typeof failure === 'string') {
    const trimmed = failure.trim();
    return trimmed.length > 0 ? trimmed : fallback;
  }
  if (isRecord(failure)) {
    const cause = typeof failure.cause === 'string' ? failure.cause.trim() : '';
    if (cause.length > 0) return cause;
    const message = typeof failure.message === 'string' ? failure.message.trim() : '';
    if (message.length > 0) return message;
  }
  return fallback;
}

type DefaultProjectCheck =
  | { readonly ok: true; readonly installationPath: string }
  | { readonly ok: false; readonly detail: string };

function verifyDefaultProject(result: RmvaDefaultProject): DefaultProjectCheck {
  const rawPath = typeof result.installationPath === 'string' ? result.installationPath.trim() : '';
  if (rawPath.length === 0) {
    return { ok: false, detail: copy.value.readFailedFallback };
  }

  const files = result.files;
  const missing: string[] = [];
  const empty: string[] = [];

  for (const requiredName of REQUIRED_DEFAULT_FILES) {
    if (!Object.prototype.hasOwnProperty.call(files, requiredName)) {
      missing.push(requiredName);
      continue;
    }
    const bytes = files[requiredName];
    if (!Array.isArray(bytes) || bytes.length === 0) {
      empty.push(requiredName);
    }
  }

  if (missing.length > 0) {
    return { ok: false, detail: copy.value.incompleteError(missing) };
  }
  if (empty.length > 0) {
    return { ok: false, detail: copy.value.emptyFileError(empty) };
  }

  return { ok: true, installationPath: normalizePath(rawPath) };
}

function publishState(nextStatus: InstallationStatus, nextPath: string | null, ready: boolean): void {
  status.value = nextStatus;
  confirmedPath.value = ready ? nextPath : null;
  emit('change', nextPath, ready);
}

const isDirty = computed(() => {
  if (confirmedPath.value === null) return false;
  const trimmed = installationInput.value.trim();
  if (trimmed.length === 0) return true;
  return normalizePath(trimmed) !== confirmedPath.value;
});

const isBusy = computed(
  () => isBrowsing.value || status.value.kind === 'detecting' || status.value.kind === 'validating'
);

const statusMessage = computed<string>(() => {
  const current = status.value;
  switch (current.kind) {
    case 'detecting':
      return copy.value.detecting;
    case 'manual-required':
      return isWindows() ? copy.value.manualRequiredWindows : copy.value.manualRequiredNonWindows;
    case 'editing':
      return copy.value.editing;
    case 'validating':
      return copy.value.validating;
    case 'found':
      return copy.value.found;
    case 'valid':
      return copy.value.valid;
    case 'error':
      return current.detail;
    default:
      return assertNever(current);
  }
});

const statusTone = computed<'neutral' | 'ok' | 'error'>(() => {
  const current = status.value;
  switch (current.kind) {
    case 'detecting':
    case 'manual-required':
    case 'editing':
    case 'validating':
      return 'neutral';
    case 'found':
    case 'valid':
      return 'ok';
    case 'error':
      return 'error';
    default:
      return assertNever(current);
  }
});

async function runAutomaticDetection(): Promise<void> {
  const token = ++requestSequence;
  publishState({ kind: 'detecting' }, null, false);

  try {
    const result = await readRmvaDefaultProject();
    if (!alive || token !== requestSequence) return;
    const verified = verifyDefaultProject(result);
    if (!verified.ok) {
      installationInput.value = '';
      publishState({ kind: 'error', detail: verified.detail }, null, false);
      return;
    }
    installationInput.value = verified.installationPath;
    publishState({ kind: 'found', installationPath: verified.installationPath }, verified.installationPath, true);
  } catch (failure: unknown) { // no-excuse-ok: catch
    if (!alive || token !== requestSequence) return;
    installationInput.value = '';
    const detail = extractErrorMessage(failure, copy.value.readFailedFallback);
    if (detail.includes('HKLM\\SOFTWARE\\Enterbrain\\RPGVXAce\\ApplicationPath')) {
      publishState({ kind: 'manual-required' }, null, false);
      return;
    }
    publishState({ kind: 'error', detail }, null, false);
  }
}

async function validateInstallationPath(rawValue: string): Promise<void> {
  const token = ++requestSequence;
  installationInput.value = rawValue;
  const trimmed = rawValue.trim();

  if (trimmed.length === 0) {
    publishState({ kind: 'error', detail: copy.value.emptyError }, null, false);
    return;
  }

  const candidate = normalizePath(trimmed);
  publishState({ kind: 'validating' }, null, false);

  try {
    const result = await readRmvaDefaultProject(candidate);
    if (!alive || token !== requestSequence) return;
    const verified = verifyDefaultProject(result);
    if (!verified.ok) {
      publishState({ kind: 'error', detail: verified.detail }, null, false);
      return;
    }
    installationInput.value = verified.installationPath;
    publishState({ kind: 'valid', installationPath: verified.installationPath }, verified.installationPath, true);
  } catch (failure: unknown) { // no-excuse-ok: catch
    if (!alive || token !== requestSequence) return;
    publishState(
      { kind: 'error', detail: extractErrorMessage(failure, copy.value.readFailedFallback) },
      null,
      false
    );
  }
}

function handleInput(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  const nextValue = event.target.value;
  installationInput.value = nextValue;
  if (confirmedPath.value !== null && isDirty.value) {
    requestSequence += 1;
    publishState({ kind: 'editing' }, null, false);
  } else if (status.value.kind === 'validating') {
    requestSequence += 1;
    publishState({ kind: 'editing' }, null, false);
  }
}

function handleChange(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  void validateInstallationPath(event.target.value);
}

async function handleBrowse(): Promise<void> {
  if (isBrowsing.value) return;
  isBrowsing.value = true;
  try {
    const selected = await openDirectoryDialog(copy.value.dialogTitle);
    if (!alive || selected === null || selected.trim().length === 0) return;
    await validateInstallationPath(selected);
  } finally {
    if (alive) {
      isBrowsing.value = false;
    }
  }
}

function handleRescan(): void {
  void runAutomaticDetection();
}

onMounted(() => {
  void runAutomaticDetection();
});
</script>

<template>
  <div
    class="rmva-default-project"
    data-testid="rmva-default-project-options"
  >
    <div class="rmva-default-project__header">
      <label
        class="rmva-default-project__label"
        for="rmva-creation-installation-path"
      >
        {{ copy.label }}
      </label>
      <div class="rmva-default-project__actions">
        <button
          type="button"
          class="rmva-default-project__button"
          data-testid="rmva-installation-browse"
          :disabled="isBrowsing"
          @click="handleBrowse"
        >
          {{ copy.browse }}
        </button>
        <button
          type="button"
          class="rmva-default-project__button"
          data-testid="rmva-installation-rescan"
          :disabled="isBusy"
          @click="handleRescan"
        >
          {{ copy.rescan }}
        </button>
      </div>
    </div>

    <input
      id="rmva-creation-installation-path"
      type="text"
      class="rmva-default-project__input"
      :class="`rmva-default-project__input--${statusTone}`"
      data-testid="rmva-installation-input"
      :value="installationInput"
      :placeholder="copy.placeholder"
      :aria-invalid="status.kind === 'error' ? 'true' : undefined"
      aria-describedby="rmva-creation-installation-status"
      spellcheck="false"
      autocomplete="off"
      @input="handleInput"
      @change="handleChange"
    >

    <p
      id="rmva-creation-installation-status"
      class="rmva-default-project__status"
      :class="`rmva-default-project__status--${statusTone}`"
      :data-status="status.kind"
      data-testid="rmva-installation-status"
      :role="status.kind === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ statusMessage }}
    </p>
  </div>
</template>

<style scoped>
.rmva-default-project {
  --rmva-inst-bg-deep: var(--bg-primary, var(--medot-canvas, #0d1117));
  --rmva-inst-bg-raised: var(--bg-tertiary, var(--medot-raised, #21262d));
  --rmva-inst-bg-hover: var(--bg-hover, var(--medot-border, #30363d));
  --rmva-inst-border: var(--border-color, var(--medot-border, #30363d));
  --rmva-inst-text-primary: var(--text-primary, var(--medot-text-strong, #e6edf3));
  --rmva-inst-text-secondary: var(--text-secondary, var(--medot-text, #c9d1d9));
  --rmva-inst-text-muted: var(--text-muted, var(--medot-muted, #8b949e));
  --rmva-inst-accent: var(--accent-color, var(--medot-accent, #58a6ff));
  --rmva-inst-selection: rgb(var(--medot-accent-rgb, 88 166 255) / 0.28);
  --rmva-inst-success: var(--success-color, var(--medot-success, #3fb950));
  --rmva-inst-error: var(--error-color, var(--medot-danger, #f85149));
  --rmva-inst-radius-sm: var(--ui-radius, 0px);
  --rmva-inst-space-xs: var(--space-xs, 4px);
  --rmva-inst-space-sm: var(--space-sm, 8px);
  --rmva-inst-space-md: var(--space-md, 12px);
  --rmva-inst-space-lg: var(--space-lg, 16px);

  display: grid;
  gap: var(--rmva-inst-space-sm);
  padding-bottom: var(--rmva-inst-space-lg);
  border-bottom: 1px solid var(--rmva-inst-border);
}

.rmva-default-project ::selection {
  background: var(--rmva-inst-selection);
  color: var(--rmva-inst-text-primary);
}

.rmva-default-project__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--rmva-inst-space-sm);
}

.rmva-default-project__label {
  color: var(--rmva-inst-text-primary);
  font-size: 14px;
  font-weight: 600;
}

.rmva-default-project__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--rmva-inst-space-sm);
}

.rmva-default-project__button {
  min-height: 44px;
  padding: var(--rmva-inst-space-xs) var(--rmva-inst-space-md);
  color: var(--rmva-inst-text-secondary);
  background: var(--rmva-inst-bg-raised);
  border: 1px solid var(--rmva-inst-border);
  border-radius: var(--rmva-inst-radius-sm);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.rmva-default-project__button:hover:not(:disabled),
.rmva-default-project__button:focus-visible {
  color: var(--rmva-inst-text-primary);
  background: var(--rmva-inst-bg-hover);
  border-color: var(--rmva-inst-accent);
  outline: none;
}

.rmva-default-project__button:active:not(:disabled) {
  background: var(--rmva-inst-bg-deep);
}

.rmva-default-project__button:focus-visible {
  outline: 2px solid var(--rmva-inst-accent);
  outline-offset: 2px;
}

.rmva-default-project__button:disabled {
  color: var(--rmva-inst-text-muted);
  cursor: not-allowed;
  opacity: 0.6;
}

.rmva-default-project__input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  box-sizing: border-box;
  padding: var(--rmva-inst-space-sm) var(--rmva-inst-space-md);
  color: var(--rmva-inst-text-primary);
  background: var(--rmva-inst-bg-deep);
  border: 1px solid var(--rmva-inst-border);
  border-radius: var(--rmva-inst-radius-sm);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 14px;
  caret-color: var(--rmva-inst-accent);
  transition: border-color 0.16s ease;
}

.rmva-default-project__input::placeholder {
  color: var(--rmva-inst-text-muted);
  font-family: inherit;
}

.rmva-default-project__input:focus-visible {
  border-color: var(--rmva-inst-accent);
  outline: 2px solid var(--rmva-inst-accent);
  outline-offset: 2px;
}

.rmva-default-project__input--error {
  border-color: var(--rmva-inst-error);
}

.rmva-default-project__status {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  user-select: text;
}

.rmva-default-project__status--neutral {
  color: var(--rmva-inst-text-muted);
}

.rmva-default-project__status--ok {
  color: var(--rmva-inst-success);
}

.rmva-default-project__status--error {
  color: var(--rmva-inst-error);
}

@media (prefers-reduced-motion: reduce) {
  .rmva-default-project__button,
  .rmva-default-project__input {
    transition: none;
  }
}
</style>
