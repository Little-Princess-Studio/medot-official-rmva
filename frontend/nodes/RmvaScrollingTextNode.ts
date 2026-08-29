/**
 * RMVA rich node: Show Scrolling Text (RGSS 105 + 405×N).
 *
 * Editable replacement for the generic passthrough. Edits the scroll speed, the
 * no-fast-forward flag, and the multi-line body; edits mark `__rmvaDirty` so the
 * export boundary regenerates a fresh 105 header plus one 405 row per line (see
 * eventCoalesce `scrollingTextCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SCROLLING_TEXT_NODE_TYPE } from '../database/eventCoalesce';

const NO_FAST_OPTIONS = [
  { label: 'Allow fast-forward', value: 0 },
  { label: 'No fast-forward', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaScrollingTextNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SCROLLING_TEXT_NODE_TYPE,
      name: 'Show Scrolling Text',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Show Scrolling Text" (scrolling message with speed and fast-forward options).',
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
      main.style.minWidth = '220px';

      main.appendChild(editor.ui.createLabel('Speed (1-8):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.speed, 2)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? Math.min(8, Math.max(1, next)) : 2;
          params.speed = value;
          editor.node.updateParam('speed', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Fast-forward:'));
      main.appendChild(
        editor.ui.createSelect(NO_FAST_OPTIONS, params.noFast === true ? 1 : 0, (val) => {
          const value = asNumber(val, 0) === 1;
          params.noFast = value;
          editor.node.updateParam('noFast', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Text:'));
      main.appendChild(
        editor.ui.createTextarea(asString(params.text), (val) => {
          params.text = val;
          editor.node.updateParam('text', val);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SCROLLING_TEXT_NODE_TYPE,
        params: {
          speed: asNumber(params.speed, 2),
          noFast: params.noFast === true,
          text: asString(params.text)
        }
      };
    }
  };
}
