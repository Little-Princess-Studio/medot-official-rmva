/**
 * RMVA rich node: Change Window Color (RGSS 138).
 *
 * Editable replacement for the generic passthrough. Edits the window Tone's
 * red/green/blue channels (-255..255); edits mark `__rmvaDirty` so the export
 * boundary regenerates a fresh 138, cloning the original Tone object and
 * overwriting only those channels (see eventCoalesce `changeWindowColorCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaChangeWindowColorNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE,
      name: 'Change Window Color',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Change Window Color" (set the window tone red/green/blue).',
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
      main.style.minWidth = '170px';

      const channelField = (label: string, key: string): void => {
        main.appendChild(editor.ui.createLabel(label));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params[key], 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? Math.min(255, Math.max(-255, next)) : 0;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      channelField('Red (-255..255):', 'red');
      channelField('Green (-255..255):', 'green');
      channelField('Blue (-255..255):', 'blue');

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE,
        params: {
          red: asNumber(params.red, 0),
          green: asNumber(params.green, 0),
          blue: asNumber(params.blue, 0)
        }
      };
    }
  };
}
