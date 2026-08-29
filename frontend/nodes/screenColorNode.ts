/**
 * Shared factory for the screen color rich nodes: Tint Screen (223) and Flash
 * Screen (224). Both carry `[colorObject, duration, wait]` where colorObject is a
 * Ruby Tone (223) or Color (224). The node edits ONLY duration (frames) and wait;
 * the color object is preserved verbatim by the coalescer. See eventCoalesce
 * `screenColorCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const WAIT_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

/** Best-effort swatch text from a preserved Ruby Tone/Color object graph. */
function describeColor(colorObject: unknown): string {
  if (typeof colorObject !== 'object' || colorObject === null) return '(preserved)';
  const ivars = (colorObject as { ivars?: unknown }).ivars;
  if (typeof ivars !== 'object' || ivars === null) return '(preserved)';
  const record = ivars as Record<string, unknown>;
  const channel = (key: string): string => {
    const v = record[key];
    return typeof v === 'number' ? String(Math.round(v)) : '?';
  };
  return `R ${channel('@red')} G ${channel('@green')} B ${channel('@blue')}`;
}

export interface ScreenColorNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
  /** Label describing the preserved color object, e.g. `'Tone'` or `'Flash Color'`. */
  colorLabel: string;
}

export function createScreenColorNode(config: ScreenColorNodeConfig) {
  return function screenColorNode(editor: MedotEditor): MedotPlugin {
    return {
      metadata: {
        type: config.type,
        name: config.name,
        icon: config.icon,
        category: 'rmva',
        description: config.description,
        inputs: [{ id: 'in', label: 'In', position: 'top' }],
        outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
      },

      render(container: HTMLElement, context: NodeContext) {
        const params = context.params;
        const markDirty = (): void => {
          params.__rmvaDirty = true;
          editor.node.updateParam('__rmvaDirty', true);
        };

        const main = document.createElement('div');
        main.style.display = 'flex';
        main.style.flexDirection = 'column';
        main.style.gap = '6px';
        main.style.minWidth = '180px';

        main.appendChild(editor.ui.createLabel(`${config.colorLabel} (preserved):`));
        const colorInfo = editor.ui.createLabel(describeColor(params.__rmvaColorObject));
        main.appendChild(colorInfo);

        main.appendChild(editor.ui.createLabel('Duration (frames):'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.duration, 60)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? Math.max(0, next) : 60;
            params.duration = value;
            editor.node.updateParam('duration', value);
            markDirty();
          })
        );

        main.appendChild(editor.ui.createLabel('Wait for Completion:'));
        main.appendChild(
          editor.ui.createSelect(WAIT_OPTIONS, params.wait === true ? 1 : 0, (val) => {
            const value = asNumber(val, 0) === 1;
            params.wait = value;
            editor.node.updateParam('wait', value);
            markDirty();
          })
        );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return {
          opcode: config.type,
          params: {
            duration: asNumber(params.duration, 60),
            wait: params.wait === true
          }
        };
      }
    };
  };
}
