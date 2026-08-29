/**
 * RMVA rich node: Erase Picture (RGSS 235).
 *
 * Carries `[id]` — removes a shown picture. See eventCoalesce
 * `erasePictureCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_ERASE_PICTURE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaErasePictureNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_ERASE_PICTURE_NODE_TYPE,
      name: 'Erase Picture',
      icon: '🧹',
      category: 'rmva',
      description: 'RPG Maker "Erase Picture" (remove a shown picture).',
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

      main.appendChild(editor.ui.createLabel('Picture Number:'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.pictureId, 1)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 1;
          params.pictureId = value;
          params.__rmvaDirty = true;
          editor.node.updateParam('pictureId', value);
          editor.node.updateParam('__rmvaDirty', true);
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_ERASE_PICTURE_NODE_TYPE,
        params: { pictureId: asNumber(params.pictureId, 1) }
      };
    }
  };
}
