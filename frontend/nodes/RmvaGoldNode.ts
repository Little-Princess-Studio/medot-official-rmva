/**
 * RMVA rich node: Change Gold (RGSS 125).
 *
 * Editable replacement for the generic passthrough on a Change Gold command.
 * Edits the operation (increase/decrease) and a constant operand amount; edits
 * mark `__rmvaDirty` so the export boundary regenerates a fresh 125 (see
 * eventCoalesce `goldCoalescer`). The variable-operand mode (operandType 1) is
 * preserved on round-trip but editing here authors a constant amount.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_GOLD_NODE_TYPE } from '../database/eventCoalesce';

const OPERATION_OPTIONS = [
  { label: 'Increase', value: 0 },
  { label: 'Decrease', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaGoldNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_GOLD_NODE_TYPE,
      name: 'Change Gold',
      icon: '💰',
      category: 'rmva',
      description: 'RPG Maker "Change Gold" (increase or decrease the party\'s gold).',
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

      main.appendChild(editor.ui.createLabel('Operation:'));
      main.appendChild(
        editor.ui.createSelect(OPERATION_OPTIONS, asNumber(params.operation, 0), (val) => {
          const value = asNumber(val, 0) === 0 ? 0 : 1;
          params.operation = value;
          editor.node.updateParam('operation', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Amount:'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.operand, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.operand = value;
          // Editing the amount authors a constant operand.
          params.operandType = 0;
          editor.node.updateParam('operand', value);
          editor.node.updateParam('operandType', 0);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_GOLD_NODE_TYPE,
        params: {
          operation: asNumber(params.operation, 0),
          operandType: asNumber(params.operandType, 0),
          operand: asNumber(params.operand, 0)
        }
      };
    }
  };
}
