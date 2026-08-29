/**
 * RMVA rich node: Shake Screen (RGSS 225).
 *
 * Editable replacement for the generic passthrough on a Shake Screen command.
 * Edits power, speed (both 0-9), and duration in frames; edits mark `__rmvaDirty`
 * so the export boundary regenerates a fresh 225 (see eventCoalesce
 * `shakeCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SHAKE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaShakeNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SHAKE_NODE_TYPE,
      name: 'Shake Screen',
      icon: '📳',
      category: 'rmva',
      description: 'RPG Maker "Shake Screen" (power, speed, and duration in frames).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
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
      main.style.minWidth = '170px';

      numberField('Power (0-9):', 'power', 5);
      numberField('Speed (0-9):', 'speed', 5);
      numberField('Duration (frames):', 'duration', 60);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SHAKE_NODE_TYPE,
        params: {
          power: asNumber(params.power, 5),
          speed: asNumber(params.speed, 5),
          duration: asNumber(params.duration, 60)
        }
      };
    }
  };
}
