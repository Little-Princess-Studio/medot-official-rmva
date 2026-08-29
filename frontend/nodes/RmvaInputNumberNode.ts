/**
 * RMVA rich node: Input Number (RGSS 103).
 *
 * Editable replacement for the generic passthrough. Edits the destination
 * variable and the digit count; edits mark `__rmvaDirty` so the export boundary
 * regenerates a fresh 103 (see eventCoalesce `inputNumberCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_INPUT_NUMBER_NODE_TYPE } from '../database/eventCoalesce';
import { createSwitchVarSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaInputNumberNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_INPUT_NUMBER_NODE_TYPE,
      name: 'Input Number',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Input Number" (prompt for a number into a variable).',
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

      const numberField = (label: string, key: string, fallback: number): void => {
        main.appendChild(editor.ui.createLabel(label));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params[key], fallback)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : fallback;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      main.appendChild(editor.ui.createLabel('Variable:'));
      main.appendChild(createSwitchVarSelect({ kind: 'variables', value: asNumber(params.variableId, 1), valueKind: 'number', onChange: (value) => {
        params.variableId = value;
        editor.node.updateParam('variableId', value);
        markDirty();
      } }));
      numberField('Digits:', 'digits', 2);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_INPUT_NUMBER_NODE_TYPE,
        params: { variableId: asNumber(params.variableId, 1), digits: asNumber(params.digits, 2) }
      };
    }
  };
}
