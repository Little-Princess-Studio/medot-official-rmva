/**
 * RMVA rich node: Get Location Info (RGSS 285).
 *
 * Carries `[variableId, infoType, designation, x, y]` — stores map info into a
 * variable. infoType 0 = terrain tag, 1 = event id, 2-4 = tile id (layer), else =
 * region id. designation 0 = direct (x/y literal), 1 = variable (x/y are variable
 * ids). All plain numbers. See eventCoalesce `locationInfoCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_LOCATION_INFO_NODE_TYPE } from '../database/eventCoalesce';
import { createSwitchVarSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const INFO_TYPE_OPTIONS = [
  { label: 'Terrain Tag', value: 0 },
  { label: 'Event ID', value: 1 },
  { label: 'Tile ID (Layer 1)', value: 2 },
  { label: 'Tile ID (Layer 2)', value: 3 },
  { label: 'Tile ID (Layer 3)', value: 4 },
  { label: 'Region ID', value: 5 }
];

const DESIGNATION_OPTIONS = [
  { label: 'Direct', value: 0 },
  { label: 'Variable', value: 1 }
];

export default function RmvaLocationInfoNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_LOCATION_INFO_NODE_TYPE,
      name: 'Get Location Info',
      icon: '📍',
      category: 'rmva',
      description: 'RPG Maker "Get Location Info" (store terrain/event/tile/region info at a position into a variable).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        editor.node.updateParam('__rmvaDirty', true);
      };

      const setNumber = (key: string, val: string, fallback: number): void => {
        const next = Number.parseInt(val, 10);
        const value = Number.isFinite(next) ? next : fallback;
        params[key] = value;
        editor.node.updateParam(key, value);
        markDirty();
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '190px';

      main.appendChild(editor.ui.createLabel('Store In Variable:'));
      main.appendChild(
        createSwitchVarSelect({ kind: 'variables', value: asNumber(params.variableId, 1), valueKind: 'number', onChange: (value) => {
          params.variableId = value;
          editor.node.updateParam('variableId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Info Type:'));
      main.appendChild(
        editor.ui.createSelect(INFO_TYPE_OPTIONS, asNumber(params.infoType, 0), (val) => {
          const value = Math.min(5, Math.max(0, asNumber(val, 0)));
          params.infoType = value;
          editor.node.updateParam('infoType', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Position:'));
      main.appendChild(
        editor.ui.createSelect(DESIGNATION_OPTIONS, asNumber(params.designation, 0), (val) => {
          const value = asNumber(val, 0) === 1 ? 1 : 0;
          params.designation = value;
          editor.node.updateParam('designation', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('X (or variable id):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.x, 0)), (val) => setNumber('x', val, 0)));

      main.appendChild(editor.ui.createLabel('Y (or variable id):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.y, 0)), (val) => setNumber('y', val, 0)));

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_LOCATION_INFO_NODE_TYPE,
        params: {
          variableId: asNumber(params.variableId, 1),
          infoType: asNumber(params.infoType, 0),
          designation: asNumber(params.designation, 0),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0)
        }
      };
    }
  };
}
