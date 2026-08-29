/**
 * RMVA rich node: Control Timer (RGSS 124).
 *
 * Editable replacement for the generic passthrough. Edits the operation
 * (start/stop) and, when starting, the countdown in seconds; edits mark
 * `__rmvaDirty` so the export boundary regenerates a fresh 124 (see eventCoalesce
 * `controlTimerCoalescer`, which omits the duration for a stop).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CONTROL_TIMER_NODE_TYPE } from '../database/eventCoalesce';

const OPERATION_OPTIONS = [
  { label: 'Start', value: 0 },
  { label: 'Stop', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaControlTimerNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CONTROL_TIMER_NODE_TYPE,
      name: 'Control Timer',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Control Timer" (start a countdown or stop the timer).',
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

      main.appendChild(editor.ui.createLabel('Operation:'));
      main.appendChild(
        editor.ui.createSelect(OPERATION_OPTIONS, asNumber(params.operation, 0), (val) => {
          const value = asNumber(val, 0) === 0 ? 0 : 1;
          params.operation = value;
          editor.node.updateParam('operation', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Seconds (start only):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.seconds, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.seconds = value;
          editor.node.updateParam('seconds', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CONTROL_TIMER_NODE_TYPE,
        params: { operation: asNumber(params.operation, 0), seconds: asNumber(params.seconds, 0) }
      };
    }
  };
}
