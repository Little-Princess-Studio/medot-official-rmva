/**
 * RMVA rich node: Call Common Event (RGSS 117).
 *
 * Editable replacement for the generic passthrough. Edits the common-event id;
 * edits mark `__rmvaDirty` so the export boundary regenerates a fresh 117 (see
 * eventCoalesce `callCommonEventCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CALL_COMMON_EVENT_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaCallCommonEventNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CALL_COMMON_EVENT_NODE_TYPE,
      name: 'Call Common Event',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Call Common Event" (run a common event inline).',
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

      main.appendChild(editor.ui.createLabel('Common event:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'common_events', value: asNumber(params.commonEventId, 1), valueKind: 'number', onChange: (value) => {
          params.commonEventId = value;
          params.__rmvaDirty = true;
          editor.node.updateParam('commonEventId', value);
          editor.node.updateParam('__rmvaDirty', true);
        } })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CALL_COMMON_EVENT_NODE_TYPE,
        params: { commonEventId: asNumber(params.commonEventId, 1) }
      };
    }
  };
}
