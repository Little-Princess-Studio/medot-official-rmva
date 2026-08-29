/**
 * Shared factory for the equippable gain-item rich nodes: Change Weapons (127)
 * and Change Armors (128). Both edit `[id, operation, operandType, operand,
 * includeEquip]` — identical UI except the label/icon/type. Editing the amount
 * authors a constant operand; the variable-operand mode is preserved on untouched
 * round-trip. See eventCoalesce `weaponCoalescer` / `armorCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { createDbRefSelect } from './dbRefSelect';

const OPERATION_OPTIONS = [
  { label: 'Increase', value: 0 },
  { label: 'Decrease', value: 1 }
];

const INCLUDE_EQUIP_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export interface EquipItemNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
  idLabel: string;
  dataTableId: string;
}

export function createEquipItemNode(config: EquipItemNodeConfig) {
  return function equipItemNode(editor: MedotEditor): MedotPlugin {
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

        main.appendChild(editor.ui.createLabel(config.idLabel));
        main.appendChild(
          createDbRefSelect({ tableId: config.dataTableId, value: asNumber(params.dataId, 1), valueKind: 'number', onChange: (value) => {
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

        main.appendChild(editor.ui.createLabel('Include Equipped:'));
        main.appendChild(
          editor.ui.createSelect(INCLUDE_EQUIP_OPTIONS, params.includeEquip === true ? 1 : 0, (val) => {
            const value = asNumber(val, 0) === 1;
            params.includeEquip = value;
            editor.node.updateParam('includeEquip', value);
            markDirty();
          })
        );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return {
          opcode: config.type,
          params: {
            dataId: asNumber(params.dataId, 1),
            operation: asNumber(params.operation, 0),
            operandType: asNumber(params.operandType, 0),
            operand: asNumber(params.operand, 1),
            includeEquip: params.includeEquip === true
          }
        };
      }
    };
  };
}
