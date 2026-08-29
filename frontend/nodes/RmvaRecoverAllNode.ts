/**
 * RMVA rich node: Recover All (RGSS 314).
 *
 * Fully recovers an actor's HP/MP/states. Only carries `[actorDesignation,
 * actorId]` (0 = whole party). Editing the actor id authors a direct designation;
 * the variable designation is preserved on untouched round-trip. See eventCoalesce
 * `recoverAllCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_RECOVER_ALL_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaRecoverAllNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_RECOVER_ALL_NODE_TYPE,
      name: 'Recover All',
      icon: '✨',
      category: 'rmva',
      description: 'RPG Maker "Recover All" (fully restore an actor or the whole party).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '170px';

      main.appendChild(editor.ui.createLabel('Actor ID (0 = party):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.actorId, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.actorId = value;
          params.actorDesignation = 0;
          params.__rmvaDirty = true;
          editor.node.updateParam('actorId', value);
          editor.node.updateParam('actorDesignation', 0);
          editor.node.updateParam('__rmvaDirty', true);
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_RECOVER_ALL_NODE_TYPE,
        params: {
          actorDesignation: asNumber(params.actorDesignation, 0),
          actorId: asNumber(params.actorId, 0)
        }
      };
    }
  };
}
