/**
 * RMVA rich node: Show Choices (RGSS 102 / 402 / 403 / 404).
 *
 * Branching node with a FIXED set of output handles — when0..when3 (RMVA caps
 * Show Choices at 4 options) plus an optional `cancel` — matching the
 * {@link choicesCoalescer} structural folding. Only the handles for choices that
 * actually exist are wired by the converter; the rest render unconnected. Each
 * branch body lives in the graph (so editing a node inside a choice propagates),
 * while the 102 header + 402/403/404 rows replay verbatim on export →
 * byte-identity for untouched choices.
 *
 * Ports:
 *   in     (target, top)    — incoming flow
 *   when0..when3 (source)   — body for each choice option
 *   cancel (source)         — body when the player cancels (403)
 *   out    (source, bottom) — flow after the choices end (404)
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CHOICES_NODE_TYPE, WHEN_HANDLES, CANCEL_HANDLE } from '../database/eventStructural';

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => (typeof entry === 'string' ? entry : String(entry)));
}

export default function RmvaChoicesNode(_editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CHOICES_NODE_TYPE,
      name: 'Show Choices',
      icon: '🔢',
      category: 'rmva',
      description: 'RPG Maker "Show Choices" (up to 4 options + cancel).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [
        { id: WHEN_HANDLES[0], label: 'Choice 1', position: 'left' },
        { id: WHEN_HANDLES[1], label: 'Choice 2', position: 'left' },
        { id: WHEN_HANDLES[2], label: 'Choice 3', position: 'right' },
        { id: WHEN_HANDLES[3], label: 'Choice 4', position: 'right' },
        { id: CANCEL_HANDLE, label: 'Cancel', position: 'right' },
        { id: 'out', label: 'Next', position: 'bottom' }
      ]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const choices = asStringArray(params.choices);

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '4px';
      main.style.minWidth = '180px';

      const title = document.createElement('div');
      title.textContent = 'Show Choices';
      title.style.fontWeight = '600';
      title.style.fontSize = '12px';
      title.style.color = '#e6edf3';
      main.appendChild(title);

      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '2px';
      choices.forEach((choice, index) => {
        const row = document.createElement('div');
        row.textContent = `${index + 1}. ${choice}`;
        row.style.fontSize = '11px';
        row.style.color = '#c9d1d9';
        list.appendChild(row);
      });
      main.appendChild(list);

      if (params.hasCancel === true) {
        const cancel = document.createElement('div');
        cancel.textContent = 'Cancel branch';
        cancel.style.fontSize = '10px';
        cancel.style.color = '#8b949e';
        main.appendChild(cancel);
      }

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CHOICES_NODE_TYPE,
        params: { choices: asStringArray(params.choices), hasCancel: params.hasCancel === true }
      };
    }
  };
}
