/**
 * RMVA rich node: Set Move Route (RGSS 205 + 505×N).
 *
 * The move-command sub-language is NOT authored here. The coalescer preserves the
 * RPG::MoveRoute object and its `@list` (plus every 505 display row) verbatim; this
 * node edits ONLY the target character id and the three top-level MoveRoute flags
 * (repeat, skippable, wait). See eventCoalesce `moveRouteCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_MOVE_ROUTE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const FLAG_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

/** Count of preserved move commands, read best-effort from the MoveRoute `@list`. */
function moveCommandCount(routeObject: unknown): number {
  if (typeof routeObject !== 'object' || routeObject === null) return 0;
  const ivars = (routeObject as { ivars?: unknown }).ivars;
  if (typeof ivars !== 'object' || ivars === null) return 0;
  const list = (ivars as Record<string, unknown>)['@list'];
  if (typeof list !== 'object' || list === null) return 0;
  const items = (list as { items?: unknown }).items;
  return Array.isArray(items) ? items.length : 0;
}

export default function RmvaMoveRouteNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_MOVE_ROUTE_NODE_TYPE,
      name: 'Set Move Route',
      icon: '🚶',
      category: 'rmva',
      description: 'RPG Maker "Set Move Route" (edit the target and flags; the move commands are preserved).',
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

      const flagSelect = (key: string, label: string): void => {
        main.appendChild(editor.ui.createLabel(`${label}:`));
        main.appendChild(
          editor.ui.createSelect(FLAG_OPTIONS, params[key] === true ? 1 : 0, (val) => {
            const value = asNumber(val, 0) === 1;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      main.appendChild(editor.ui.createLabel('Character (-1 player, 0 this event, 1+ event id):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.charId, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.charId = value;
          editor.node.updateParam('charId', value);
          markDirty();
        })
      );

      const count = moveCommandCount(params.__rmvaRouteObject);
      main.appendChild(editor.ui.createLabel(`Move commands (preserved): ${count}`));

      flagSelect('repeat', 'Repeat Movements');
      flagSelect('skippable', 'Skip If Cannot Move');
      flagSelect('wait', 'Wait for Completion');

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_MOVE_ROUTE_NODE_TYPE,
        params: {
          charId: asNumber(params.charId, 0),
          repeat: params.repeat === true,
          skippable: params.skippable === true,
          wait: params.wait === true
        }
      };
    }
  };
}
