/**
 * RMVA rich node: Rotate Picture (RGSS 233).
 *
 * Carries `[id, speed]` — a signed rotation speed (sign sets direction). See
 * eventCoalesce `rotatePictureCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_ROTATE_PICTURE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaRotatePictureNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_ROTATE_PICTURE_NODE_TYPE,
      name: 'Rotate Picture',
      icon: '🔄',
      category: 'rmva',
      description: 'RPG Maker "Rotate Picture" (spin a shown picture; sign sets direction).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        editor.node.updateParam('__rmvaDirty', true);
      };

      const setNumber = (key: string, val: string, fallback: number): void => {
        const next = Number.parseInt(val, 10);
        const value = Number.isFinite(next) ? next : fallback;
        params[key] = value;
        editor.node.updateParam(key, value);
        markDirty();
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '170px';

      main.appendChild(editor.ui.createLabel('Picture Number:'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.pictureId, 1)), (val) => setNumber('pictureId', val, 1))
      );

      main.appendChild(editor.ui.createLabel('Speed (+/- direction):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.speed, 0)), (val) => setNumber('speed', val, 0))
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_ROTATE_PICTURE_NODE_TYPE,
        params: {
          pictureId: asNumber(params.pictureId, 1),
          speed: asNumber(params.speed, 0)
        }
      };
    }
  };
}
