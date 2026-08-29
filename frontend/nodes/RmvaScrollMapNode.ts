/**
 * RMVA rich node: Scroll Map (RGSS 204).
 *
 * Editable replacement for the generic passthrough on a Scroll Map command.
 * Edits direction (2=down/4=left/6=right/8=up), distance in tiles, and speed
 * (1-6); edits mark `__rmvaDirty` so the export boundary regenerates a fresh 204
 * (see eventCoalesce `scrollMapCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SCROLL_MAP_NODE_TYPE } from '../database/eventCoalesce';

const DIRECTION_OPTIONS = [
  { label: 'Down', value: 2 },
  { label: 'Left', value: 4 },
  { label: 'Right', value: 6 },
  { label: 'Up', value: 8 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaScrollMapNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SCROLL_MAP_NODE_TYPE,
      name: 'Scroll Map',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Scroll Map" (direction, distance in tiles, and speed).',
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

      main.appendChild(editor.ui.createLabel('Direction:'));
      main.appendChild(
        editor.ui.createSelect(DIRECTION_OPTIONS, asNumber(params.direction, 2), (val) => {
          const value = asNumber(val, 2);
          params.direction = value;
          editor.node.updateParam('direction', value);
          markDirty();
        })
      );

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

      numberField('Distance (tiles):', 'distance', 1);
      numberField('Speed (1-6):', 'speed', 4);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SCROLL_MAP_NODE_TYPE,
        params: {
          direction: asNumber(params.direction, 2),
          distance: asNumber(params.distance, 1),
          speed: asNumber(params.speed, 4)
        }
      };
    }
  };
}
