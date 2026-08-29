/**
 * RMVA rich node: Show Text (RGSS 101 + 401×N).
 *
 * Editable replacement for the generic passthrough on Show Text runs. Renders the
 * message lines in a textarea plus the window position; edits set the params and
 * mark the node `__rmvaDirty` so the export boundary regenerates a fresh 101+401
 * command run (see eventCoalesce `textCoalescer.expand`). Untouched nodes keep
 * `__rmvaRun` and round-trip byte-identically.
 *
 * Single input (`in`, top) + single output (`out`, bottom) — Show Text is linear.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_TEXT_NODE_TYPE } from '../database/eventCoalesce';

const POSITION_OPTIONS = [
  { label: 'Top', value: 0 },
  { label: 'Middle', value: 1 },
  { label: 'Bottom', value: 2 }
];

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaTextNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_TEXT_NODE_TYPE,
      name: 'Show Text',
      icon: '💬',
      category: 'rmva',
      description: 'RPG Maker "Show Text" message (editable).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '200px';

      main.appendChild(editor.ui.createLabel('Message:'));
      const textarea = editor.ui.createTextarea(
        asString(params.text),
        (value) => {
          params.text = value;
          params.__rmvaDirty = true;
          editor.node.updateParam('text', value);
          editor.node.updateParam('__rmvaDirty', true);
        },
        { rows: 3, placeholder: 'Message text…' }
      );
      main.appendChild(textarea);

      main.appendChild(editor.ui.createLabel('Window Position:'));
      const positionSelect = editor.ui.createSelect(
        POSITION_OPTIONS,
        asNumber(params.position, 2),
        (value) => {
          const next = asNumber(value, 2);
          params.position = next;
          params.__rmvaDirty = true;
          editor.node.updateParam('position', next);
          editor.node.updateParam('__rmvaDirty', true);
        }
      );
      main.appendChild(positionSelect);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_TEXT_NODE_TYPE,
        params: { text: asString(params.text), position: asNumber(params.position, 2) }
      };
    }
  };
}
