/**
 * Shared builder for `[target, id, wait]` character-effect nodes (Show Animation
 * 212 / Show Balloon Icon 213). Both pick a target character, a numeric id
 * (animation or balloon), and a wait-for-completion flag. Byte-identity holds via
 * the retained origin command (see eventCoalesce `targetIdWaitCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { createDbRefSelect } from './dbRefSelect';

const TARGET_OPTIONS = [
  { label: 'Player', value: -1 },
  { label: 'This Event', value: 0 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Build a node factory for a target/id/wait command. */
export function makeTargetIdWaitNode(
  nodeType: string,
  name: string,
  description: string,
  idKey: string,
  idLabel: string,
  tableId?: string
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

      // Target: preset Player/This Event, plus a free numeric event id.
      main.appendChild(editor.ui.createLabel('Target:'));
      const presets = TARGET_OPTIONS.map((option) => option.value);
      const current = asNumber(params.target, 0);
      main.appendChild(
        editor.ui.createSelect(
          presets.includes(current) ? TARGET_OPTIONS : [...TARGET_OPTIONS, { label: `Event #${current}`, value: current }],
          current,
          (val) => {
            const value = asNumber(val, 0);
            params.target = value;
            editor.node.updateParam('target', value);
            markDirty();
          }
        )
      );

      main.appendChild(editor.ui.createLabel('Target event id (overrides preset):'));
      main.appendChild(
        editor.ui.createInput(String(current), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.target = value;
          editor.node.updateParam('target', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel(idLabel));
      main.appendChild(
        tableId === undefined
          ? editor.ui.createInput(String(asNumber(params[idKey], 1)), (val) => {
              const next = Number.parseInt(val, 10);
              const value = Number.isFinite(next) ? next : 1;
              params[idKey] = value;
              editor.node.updateParam(idKey, value);
              markDirty();
            })
          : createDbRefSelect({ tableId, value: asNumber(params[idKey], 1), valueKind: 'number', onChange: (value) => {
              params[idKey] = value;
              editor.node.updateParam(idKey, value);
              markDirty();
            } })
      );

      main.appendChild(editor.ui.createLabel('Wait for completion:'));
      main.appendChild(
        editor.ui.createSelect(
          [
            { label: 'No', value: 0 },
            { label: 'Yes', value: 1 }
          ],
          params.wait === true ? 1 : 0,
          (val) => {
            const value = asNumber(val, 0) === 1;
            params.wait = value;
            editor.node.updateParam('wait', value);
            markDirty();
          }
        )
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: nodeType,
        params: {
          target: asNumber(params.target, 0),
          [idKey]: asNumber(params[idKey], 1),
          wait: params.wait === true
        }
      };
    }
  });
}
