/**
 * RMVA rich node: Change Vehicle Graphic (RGSS 323).
 *
 * Carries `[vehicleType, characterName, characterIndex]` — vehicleType 0 = boat,
 * 1 = ship, 2 = airship. Asset name is edited as a plain string (no asset
 * browser). See eventCoalesce `vehicleGraphicCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_VEHICLE_GRAPHIC_NODE_TYPE } from '../database/eventCoalesce';
import { createAssetPickerInput } from './assetPickerInput';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const VEHICLE_OPTIONS = [
  { label: 'Boat', value: 0 },
  { label: 'Ship', value: 1 },
  { label: 'Airship', value: 2 }
];

export default function RmvaVehicleGraphicNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
      name: 'Change Vehicle Graphic',
      icon: '⛵',
      category: 'rmva',
      description: 'RPG Maker "Change Vehicle Graphic" (set a vehicle\'s sprite).',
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
      main.style.minWidth = '190px';

      main.appendChild(editor.ui.createLabel('Vehicle:'));
      main.appendChild(
        editor.ui.createSelect(VEHICLE_OPTIONS, asNumber(params.vehicleType, 0), (val) => {
          const value = Math.min(2, Math.max(0, asNumber(val, 0)));
          params.vehicleType = value;
          editor.node.updateParam('vehicleType', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Character Sheet Name:'));
      main.appendChild(
        createAssetPickerInput({
          subfolder: 'Characters',
          value: firstString(params.characterName),
          onChange: (val) => {
            params.characterName = val;
            editor.node.updateParam('characterName', val);
            markDirty();
          },
          placeholder: 'e.g. Vehicle'
        })
      );

      main.appendChild(editor.ui.createLabel('Character Index (0-7):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.characterIndex, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.characterIndex = value;
          editor.node.updateParam('characterIndex', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
        params: {
          vehicleType: asNumber(params.vehicleType, 0),
          characterName: firstString(params.characterName),
          characterIndex: asNumber(params.characterIndex, 0)
        }
      };
    }
  };
}
