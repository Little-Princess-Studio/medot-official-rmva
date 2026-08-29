/**
 * RMVA rich node: Control Self Switch (RGSS 123).
 *
 * Editable replacement for the generic passthrough on a Control Self Switch
 * command. Edits the self-switch letter (A..D) and the ON/OFF value; edits mark
 * the node `__rmvaDirty` so the export boundary regenerates a fresh 123 command
 * (see eventCoalesce `selfSwitchCoalescer.expand`). Untouched nodes keep
 * `__rmvaRun` and round-trip byte-identically.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SELF_SWITCH_NODE_TYPE } from '../database/eventCoalesce';

const CHAR_OPTIONS = [
  { label: 'A', value: 'A' },
  { label: 'B', value: 'B' },
  { label: 'C', value: 'C' },
  { label: 'D', value: 'D' }
];

const VALUE_OPTIONS = [
  { label: 'ON', value: 0 },
  { label: 'OFF', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asChar(value: unknown): string {
  return typeof value === 'string' && ['A', 'B', 'C', 'D'].includes(value) ? value : 'A';
}

export default function RmvaSelfSwitchNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SELF_SWITCH_NODE_TYPE,
      name: 'Control Self Switch',
      icon: '🔵',
      category: 'rmva',
      description: 'RPG Maker "Control Self Switch" (turn this event\'s A-D switch ON/OFF).',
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

      main.appendChild(editor.ui.createLabel('Self Switch:'));
      main.appendChild(
        editor.ui.createSelect(CHAR_OPTIONS, asChar(params.ch), (val) => {
          const value = asChar(val);
          params.ch = value;
          editor.node.updateParam('ch', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Operation:'));
      main.appendChild(
        editor.ui.createSelect(VALUE_OPTIONS, asNumber(params.value, 0), (val) => {
          const value = asNumber(val, 0) === 0 ? 0 : 1;
          params.value = value;
          editor.node.updateParam('value', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SELF_SWITCH_NODE_TYPE,
        params: { ch: asChar(params.ch), value: asNumber(params.value, 0) }
      };
    }
  };
}
