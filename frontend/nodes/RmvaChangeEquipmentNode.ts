/**
 * RMVA rich node: Change Equipment (RGSS 319).
 *
 * Editable replacement for the generic passthrough. Edits the actor, the
 * equipment slot, and the item id (0 unequips); edits mark `__rmvaDirty` so the
 * export boundary regenerates a fresh 319 (see eventCoalesce
 * `changeEquipmentCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_EQUIPMENT_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

const SLOT_OPTIONS = [
  { label: 'Weapon', value: 0 },
  { label: 'Shield', value: 1 },
  { label: 'Head', value: 2 },
  { label: 'Body', value: 3 },
  { label: 'Accessory', value: 4 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaChangeEquipmentNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CHANGE_EQUIPMENT_NODE_TYPE,
      name: 'Change Equipment',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Change Equipment" (equip or unequip an actor slot).',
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
      main.style.minWidth = '178px';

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

      main.appendChild(editor.ui.createLabel('Actor:'));
      main.appendChild(createDbRefSelect({ tableId: 'actors', value: asNumber(params.actorId, 1), valueKind: 'number', onChange: (value) => {
        params.actorId = value;
        editor.node.updateParam('actorId', value);
        markDirty();
      } }));

      main.appendChild(editor.ui.createLabel('Slot:'));
      main.appendChild(
        editor.ui.createSelect(SLOT_OPTIONS, asNumber(params.slotId, 0), (val) => {
          const value = asNumber(val, 0);
          params.slotId = value;
          editor.node.updateParam('slotId', value);
          markDirty();
        })
      );

      numberField('Item id (0 = unequip):', 'itemId', 0);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CHANGE_EQUIPMENT_NODE_TYPE,
        params: {
          actorId: asNumber(params.actorId, 1),
          slotId: asNumber(params.slotId, 0),
          itemId: asNumber(params.itemId, 0)
        }
      };
    }
  };
}
