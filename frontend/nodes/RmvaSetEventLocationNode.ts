/**
 * RMVA rich node: Set Event Location (RGSS 203).
 *
 * Editable replacement for the generic passthrough. Edits the target event id,
 * designation (direct/by variable/swap), x/y, and facing direction; edits mark
 * `__rmvaDirty` so the export boundary regenerates a fresh 203 (see eventCoalesce
 * `setEventLocationCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SET_EVENT_LOCATION_NODE_TYPE } from '../database/eventCoalesce';

const DESIGNATION_OPTIONS = [
  { label: 'Direct', value: 0 },
  { label: 'By Variable', value: 1 },
  { label: 'Swap with Event', value: 2 }
];

const DIRECTION_OPTIONS = [
  { label: 'Retain', value: 0 },
  { label: 'Down', value: 2 },
  { label: 'Left', value: 4 },
  { label: 'Right', value: 6 },
  { label: 'Up', value: 8 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaSetEventLocationNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SET_EVENT_LOCATION_NODE_TYPE,
      name: 'Set Event Location',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Set Event Location" (move an event to a map position and facing).',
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
      main.style.minWidth = '180px';

      main.appendChild(editor.ui.createLabel('Event id (0 = this event):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.eventId, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.eventId = value;
          editor.node.updateParam('eventId', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Designation:'));
      main.appendChild(
        editor.ui.createSelect(DESIGNATION_OPTIONS, asNumber(params.designation, 0), (val) => {
          const value = asNumber(val, 0);
          params.designation = value;
          editor.node.updateParam('designation', value);
          markDirty();
        })
      );

      const numberField = (label: string, key: string): void => {
        main.appendChild(editor.ui.createLabel(label));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params[key], 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : 0;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      numberField('X (tile or variable):', 'x');
      numberField('Y (tile or variable):', 'y');

      main.appendChild(editor.ui.createLabel('Direction:'));
      main.appendChild(
        editor.ui.createSelect(DIRECTION_OPTIONS, asNumber(params.direction, 0), (val) => {
          const value = asNumber(val, 0);
          params.direction = value;
          editor.node.updateParam('direction', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SET_EVENT_LOCATION_NODE_TYPE,
        params: {
          eventId: asNumber(params.eventId, 0),
          designation: asNumber(params.designation, 0),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0),
          direction: asNumber(params.direction, 0)
        }
      };
    }
  };
}
