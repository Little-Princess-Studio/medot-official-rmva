/**
 * RMVA rich node: Select Item (RGSS 104).
 *
 * Editable replacement for the generic passthrough. Edits the destination
 * variable and the item type filter; edits mark `__rmvaDirty` so the export
 * boundary regenerates a fresh 104 (see eventCoalesce `selectItemCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SELECT_ITEM_NODE_TYPE } from '../database/eventCoalesce';
import { createSwitchVarSelect } from './dbRefSelect';

const ITEM_TYPE_OPTIONS = [
  { label: 'Regular Item', value: 0 },
  { label: 'Key Item', value: 1 },
  { label: 'Hidden Item A', value: 2 },
  { label: 'Hidden Item B', value: 3 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaSelectItemNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SELECT_ITEM_NODE_TYPE,
      name: 'Select Item',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Select Item" (prompt to pick an item into a variable).',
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
      main.style.minWidth = '175px';

      main.appendChild(editor.ui.createLabel('Variable:'));
      main.appendChild(
        createSwitchVarSelect({ kind: 'variables', value: asNumber(params.variableId, 1), valueKind: 'number', onChange: (value) => {
          params.variableId = value;
          editor.node.updateParam('variableId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Item type:'));
      main.appendChild(
        editor.ui.createSelect(ITEM_TYPE_OPTIONS, asNumber(params.itemType, 0), (val) => {
          const value = asNumber(val, 0);
          params.itemType = value;
          editor.node.updateParam('itemType', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SELECT_ITEM_NODE_TYPE,
        params: { variableId: asNumber(params.variableId, 1), itemType: asNumber(params.itemType, 0) }
      };
    }
  };
}
