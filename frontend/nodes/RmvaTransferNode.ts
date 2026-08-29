/**
 * RMVA rich node: Transfer Player (RGSS 201).
 *
 * Editable replacement for the generic passthrough on a Transfer Player command.
 * Edits the destination map id + x/y (direct designation) and the fade type;
 * edits mark `__rmvaDirty` so the export boundary regenerates a fresh 201 (see
 * eventCoalesce `transferCoalescer`). The variable-designation mode is preserved
 * on round-trip; editing here authors a direct destination.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_TRANSFER_NODE_TYPE } from '../database/eventCoalesce';

const FADE_OPTIONS = [
  { label: 'Black', value: 0 },
  { label: 'White', value: 1 },
  { label: 'None', value: 2 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaTransferNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_TRANSFER_NODE_TYPE,
      name: 'Transfer Player',
      icon: '🚪',
      category: 'rmva',
      description: 'RPG Maker "Transfer Player" (move the player to a map location).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        // Editing coordinates authors a direct (non-variable) designation.
        params.designation = 0;
        editor.node.updateParam('designation', 0);
        editor.node.updateParam('__rmvaDirty', true);
      };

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

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '180px';

      numberField('Map ID:', 'mapId', 1);
      numberField('X:', 'x', 0);
      numberField('Y:', 'y', 0);

      main.appendChild(editor.ui.createLabel('Fade:'));
      main.appendChild(
        editor.ui.createSelect(FADE_OPTIONS, asNumber(params.fade, 0), (val) => {
          const value = asNumber(val, 0);
          params.fade = value;
          editor.node.updateParam('fade', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_TRANSFER_NODE_TYPE,
        params: {
          designation: asNumber(params.designation, 0),
          mapId: asNumber(params.mapId, 1),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0),
          direction: asNumber(params.direction, 0),
          fade: asNumber(params.fade, 0)
        }
      };
    }
  };
}
