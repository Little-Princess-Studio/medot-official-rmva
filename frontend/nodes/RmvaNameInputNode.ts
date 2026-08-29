/**
 * RMVA rich node: Name Input Processing (RGSS 303).
 *
 * Opens the name-entry scene for a fixed actor with a character-count cap. Carries
 * `[actorId, maxChars]`, both plain numbers. See eventCoalesce `nameInputCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_NAME_INPUT_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export default function RmvaNameInputNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_NAME_INPUT_NODE_TYPE,
      name: 'Name Input',
      icon: '✏️',
      category: 'rmva',
      description: 'RPG Maker "Name Input Processing" (let the player rename an actor).',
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

      main.appendChild(editor.ui.createLabel('Actor:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'actors', value: asNumber(params.actorId, 1), valueKind: 'number', onChange: (value) => {
          params.actorId = value;
          editor.node.updateParam('actorId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Max Characters (1-16):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.maxChars, 8)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? clampRange(next, 1, 16) : 8;
          params.maxChars = value;
          editor.node.updateParam('maxChars', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_NAME_INPUT_NODE_TYPE,
        params: {
          actorId: asNumber(params.actorId, 1),
          maxChars: asNumber(params.maxChars, 8)
        }
      };
    }
  };
}
