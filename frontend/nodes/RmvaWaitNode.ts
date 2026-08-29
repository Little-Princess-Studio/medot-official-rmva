/**
 * RMVA rich node: Wait (RGSS 230).
 *
 * Editable replacement for the generic passthrough on a Wait command. Edits the
 * frame count (RMVA waits in frames, 60 = 1s); edits mark `__rmvaDirty` so the
 * export boundary regenerates a fresh 230 (see eventCoalesce `waitCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_WAIT_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaWaitNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_WAIT_NODE_TYPE,
      name: 'Wait',
      icon: '⏳',
      category: 'rmva',
      description: 'RPG Maker "Wait" (pause for a number of frames; 60 = 1 second).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '160px';

      main.appendChild(editor.ui.createLabel('Duration (frames):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.frames, 60)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.frames = value;
          params.__rmvaDirty = true;
          editor.node.updateParam('frames', value);
          editor.node.updateParam('__rmvaDirty', true);
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return { opcode: RMVA_WAIT_NODE_TYPE, params: { frames: asNumber(params.frames, 60) } };
    }
  };
}
