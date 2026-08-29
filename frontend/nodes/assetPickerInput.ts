/**
 * Shared DOM helper: an asset-name input with a native `<datalist>` autocomplete
 * populated from the project's graphics folder (via {@link listGraphicNames}).
 *
 * Flowchart nodes render with raw DOM (no Vue), and the SDK's `createInput` has no
 * asset-picker variant, so this builds an `<input list>` + `<datalist>` directly.
 * The value stays a plain free-text string (byte-identity safe: users can still
 * type any name, including RTP assets not on disk). Asset population is best-effort
 * and degrades to a plain input when the project store or assets are unavailable
 * (e.g. unit tests with no pinia, or before a project is imported).
 */

import { useProjectStore } from '../../../store/useProjectStore';
import { listGraphicNames, resolveGraphicUrl } from '../graphicResolver';

let datalistSeq = 0;

export interface AssetPickerConfig {
  /** Graphics subfolder to list, e.g. `'Characters'` or `'Faces'`. */
  subfolder: string;
  /** Current asset name. */
  value: string;
  /** Fired on every edit with the new (free-text) value. */
  onChange: (value: string) => void;
  placeholder?: string;
  /** Whether to show a thumbnail below the input. Defaults to `true`. */
  showPreview?: boolean;
}

async function populatePreview(
  preview: HTMLImageElement,
  input: HTMLInputElement,
  subfolder: string,
  name: string
): Promise<void> {
  if (name.length === 0) {
    preview.style.display = 'none';
    return;
  }

  try {
    const store = useProjectStore();
    const graphicsDir = store.project.assetConfig.tilesetsDir;
    const rtpPath = store.project.rtpPath;
    if (typeof graphicsDir !== 'string' || graphicsDir.length === 0) {
      preview.style.display = 'none';
      return;
    }

    const url = await resolveGraphicUrl(name, subfolder, graphicsDir, rtpPath);
    if (input.value !== name || url === undefined) {
      preview.style.display = 'none';
      return;
    }

    preview.src = url;
    preview.style.display = '';
  } catch {
    // No pinia / no project / fs error → leave the free-text input usable.
    preview.style.display = 'none';
  }
}

async function populateDatalist(datalist: HTMLDataListElement, subfolder: string): Promise<void> {
  try {
    const store = useProjectStore();
    const graphicsDir = store.project.assetConfig.tilesetsDir;
    const rtpPath = store.project.rtpPath;
    if (typeof graphicsDir !== 'string' || graphicsDir.length === 0) return;

    const names = await listGraphicNames(subfolder, graphicsDir, rtpPath);
    for (const name of names) {
      const option = document.createElement('option');
      option.value = name;
      datalist.appendChild(option);
    }
  } catch {
    // No pinia / no project / fs error → leave as a plain free-text input.
  }
}

/**
 * Build an asset-name input wrapped with its `<datalist>`. Returns the wrapper
 * element (containing exactly one `<input>`), ready to append after a label.
 */
export function createAssetPickerInput(config: AssetPickerConfig): HTMLElement {
  const wrapper = document.createElement('div');

  const input = document.createElement('input');
  input.type = 'text';
  // Reuse the host's SDK input theme (see PluginNodeHost's `:deep(.sdk-input)`)
  // so this raw-DOM control matches every `editor.ui.createInput` field instead
  // of falling back to the browser's default white background.
  input.className = 'sdk-input';
  input.value = config.value;
  if (config.placeholder !== undefined) input.placeholder = config.placeholder;

  const listId = `rmva-asset-list-${datalistSeq}`;
  datalistSeq += 1;
  input.setAttribute('list', listId);

  const datalist = document.createElement('datalist');
  datalist.id = listId;

  const previewEnabled = config.showPreview !== false;
  const preview = previewEnabled ? document.createElement('img') : undefined;
  let previewTimeout: ReturnType<typeof setTimeout> | undefined;
  if (preview !== undefined) {
    preview.alt = '';
    preview.style.display = 'none';
    preview.style.maxWidth = '100%';
    preview.style.maxHeight = '96px';
    preview.style.objectFit = 'contain';
    preview.style.background = 'rgba(255, 255, 255, 0.04)';
    preview.style.border = '1px solid rgba(255, 255, 255, 0.12)';
    preview.style.borderRadius = '3px';
    preview.onerror = () => {
      preview.style.display = 'none';
      preview.removeAttribute('src');
    };
  }

  input.addEventListener('input', () => {
    config.onChange(input.value);
    if (preview === undefined) return;

    if (previewTimeout !== undefined) clearTimeout(previewTimeout);
    previewTimeout = setTimeout(() => {
      void populatePreview(preview, input, config.subfolder, input.value);
    }, 250);
  });

  wrapper.appendChild(input);
  wrapper.appendChild(datalist);
  if (preview !== undefined) {
    wrapper.appendChild(preview);
    void populatePreview(preview, input, config.subfolder, input.value);
  }

  void populateDatalist(datalist, config.subfolder);

  return wrapper;
}
