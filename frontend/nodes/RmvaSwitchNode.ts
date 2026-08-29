/**
 * RMVA rich node: Control Switches (RGSS 121).
 *
 * Editable replacement for the generic passthrough on a Control Switches command.
 * Edits the switch id range (start..end) and the ON/OFF value; edits mark the
 * node `__rmvaDirty` so the export boundary regenerates a fresh 121 command (see
 * eventCoalesce `switchCoalescer.expand`). Untouched nodes keep `__rmvaRun` and
 * round-trip byte-identically.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SWITCH_NODE_TYPE } from '../database/eventCoalesce';
import { createSwitchVarSelect } from './dbRefSelect';

const VALUE_OPTIONS = [
  { label: 'ON', value: 0 },
  { label: 'OFF', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaSwitchNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SWITCH_NODE_TYPE,
      name: 'Control Switches',
      icon: '🔘',
      category: 'rmva',
      description: 'RPG Maker "Control Switches" (turn a switch range ON/OFF).',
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

      main.appendChild(editor.ui.createLabel('First Switch:'));
      main.appendChild(
        createSwitchVarSelect({ kind: 'switches', value: asNumber(params.startId, 1), valueKind: 'number', onChange: (value) => {
          params.startId = value;
          editor.node.updateParam('startId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Last Switch:'));
      main.appendChild(
        createSwitchVarSelect({ kind: 'switches', value: asNumber(params.endId, asNumber(params.startId, 1)), valueKind: 'number', onChange: (value) => {
          params.endId = value;
          editor.node.updateParam('endId', value);
          markDirty();
        } })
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
        opcode: RMVA_SWITCH_NODE_TYPE,
        params: {
          startId: asNumber(params.startId, 1),
          endId: asNumber(params.endId, asNumber(params.startId, 1)),
          value: asNumber(params.value, 0)
        }
      };
    }
  };
}
