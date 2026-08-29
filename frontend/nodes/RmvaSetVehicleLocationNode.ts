/**
 * RMVA rich node: Set Vehicle Location (RGSS 202).
 *
 * Editable replacement for the generic passthrough. Edits the vehicle
 * (boat/ship/airship), designation (direct/by variable), and x/y; edits mark
 * `__rmvaDirty` so the export boundary regenerates a fresh 202 (see eventCoalesce
 * `setVehicleLocationCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SET_VEHICLE_LOCATION_NODE_TYPE } from '../database/eventCoalesce';

const VEHICLE_OPTIONS = [
  { label: 'Boat', value: 0 },
  { label: 'Ship', value: 1 },
  { label: 'Airship', value: 2 }
];

const DESIGNATION_OPTIONS = [
  { label: 'Direct', value: 0 },
  { label: 'By Variable', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaSetVehicleLocationNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SET_VEHICLE_LOCATION_NODE_TYPE,
      name: 'Set Vehicle Location',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Set Vehicle Location" (move a vehicle to a map position).',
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

      main.appendChild(editor.ui.createLabel('Vehicle:'));
      main.appendChild(
        editor.ui.createSelect(VEHICLE_OPTIONS, asNumber(params.vehicle, 0), (val) => {
          const value = asNumber(val, 0);
          params.vehicle = value;
          editor.node.updateParam('vehicle', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Designation:'));
      main.appendChild(
        editor.ui.createSelect(DESIGNATION_OPTIONS, asNumber(params.designation, 0), (val) => {
          const value = asNumber(val, 0) === 0 ? 0 : 1;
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

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SET_VEHICLE_LOCATION_NODE_TYPE,
        params: {
          vehicle: asNumber(params.vehicle, 0),
          designation: asNumber(params.designation, 0),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0)
        }
      };
    }
  };
}
