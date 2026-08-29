/**
 * RMVA rich node: Change Items (RGSS 126).
 *
 * Editable replacement for the generic passthrough on a Change Items command.
 * Edits the item id, the operation (increase/decrease), and a constant amount;
 * edits mark `__rmvaDirty` so the export boundary regenerates a fresh 126 (see
 * eventCoalesce `itemCoalescer`). The variable-operand mode is preserved on
 * untouched round-trip; editing the amount authors a constant operand.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_ITEM_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

const OPERATION_OPTIONS = [
  { label: 'Increase', value: 0 },
  { label: 'Decrease', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaItemNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_ITEM_NODE_TYPE,
      name: 'Change Items',
      icon: '🎒',
      category: 'rmva',
      description: 'RPG Maker "Change Items" (increase or decrease an item in the inventory).',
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

      main.appendChild(editor.ui.createLabel('Item:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'items', value: asNumber(params.dataId, 1), valueKind: 'number', onChange: (value) => {
          params.dataId = value;
          editor.node.updateParam('dataId', value);
          markDirty();
        } })
      );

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
        editor.ui.createInput(String(asNumber(params.operand, 1)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 1;
          params.operand = value;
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
        opcode: RMVA_ITEM_NODE_TYPE,
        params: {
          dataId: asNumber(params.dataId, 1),
          operation: asNumber(params.operation, 0),
          operandType: asNumber(params.operandType, 0),
          operand: asNumber(params.operand, 1)
        }
      };
    }
  };
}
