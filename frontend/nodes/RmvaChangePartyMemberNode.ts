/**
 * RMVA rich node: Change Party Member (RGSS 129).
 *
 * Editable replacement for the generic passthrough. Edits the actor, operation
 * (add/remove), and the initialize flag; edits mark `__rmvaDirty` so the export
 * boundary regenerates a fresh 129 (see eventCoalesce `changePartyMemberCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

const OPERATION_OPTIONS = [
  { label: 'Add', value: 0 },
  { label: 'Remove', value: 1 }
];

const INITIALIZE_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaChangePartyMemberNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,
      name: 'Change Party Member',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Change Party Member" (add or remove an actor from the party).',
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

      main.appendChild(editor.ui.createLabel('Actor:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'actors', value: asNumber(params.actorId, 1), valueKind: 'number', onChange: (value) => {
          params.actorId = value;
          editor.node.updateParam('actorId', value);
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

      main.appendChild(editor.ui.createLabel('Initialize (on add):'));
      main.appendChild(
        editor.ui.createSelect(INITIALIZE_OPTIONS, params.initialize === true ? 1 : 0, (val) => {
          const value = asNumber(val, 0) === 1;
          params.initialize = value;
          editor.node.updateParam('initialize', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,
        params: {
          actorId: asNumber(params.actorId, 1),
          operation: asNumber(params.operation, 0),
          initialize: params.initialize === true
        }
      };
    }
  };
}
