/**
 * Shared builder for `[actorId, value]` actor nodes (Change Name 320, Change
 * Class 321, Change Nickname 324). The value is either free text or a numeric id.
 * Byte-identity holds via the retained origin command (see eventCoalesce
 * `actorValueCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { createDbRefSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Build a node factory for an actorId + value command. */
export function makeActorValueNode(
  nodeType: string,
  name: string,
  description: string,
  valueKey: string,
  valueLabel: string,
  valueKind: 'string' | 'number',
  valueTableId?: string
): (editor: MedotEditor) => MedotPlugin {
  return (editor: MedotEditor): MedotPlugin => ({
    metadata: {
      type: nodeType,
      name,
      icon: '?',
      category: 'rmva',
      description,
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
      main.style.minWidth = '175px';

      main.appendChild(editor.ui.createLabel('Actor id:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'actors', value: asNumber(params.actorId, 1), valueKind: 'number', onChange: (value) => {
          params.actorId = value;
          editor.node.updateParam('actorId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel(valueLabel));
      const initial = valueKind === 'string'
        ? asString(params[valueKey])
        : String(asNumber(params[valueKey], 1));
      main.appendChild(
        valueTableId === undefined
          ? editor.ui.createInput(initial, (val) => {
          if (valueKind === 'string') {
            params[valueKey] = val;
            editor.node.updateParam(valueKey, val);
          } else {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : 1;
            params[valueKey] = value;
            editor.node.updateParam(valueKey, value);
          }
          markDirty();
          })
          : createDbRefSelect({ tableId: valueTableId, value: asNumber(params[valueKey], 1), valueKind: 'number', onChange: (value) => {
              params[valueKey] = value;
              editor.node.updateParam(valueKey, value);
              markDirty();
            } })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: nodeType,
        params: {
          actorId: asNumber(params.actorId, 1),
          [valueKey]: valueKind === 'string' ? asString(params[valueKey]) : asNumber(params[valueKey], 1)
        }
      };
    }
  });
}
