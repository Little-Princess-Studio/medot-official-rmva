/**
 * RMVA rich node: Conditional Branch (RGSS 111 / 411 / 412).
 *
 * Branching node with real then/else output handles, matching the
 * {@link ifCoalescer} structural folding in eventStructural.ts. The then/else
 * BODIES live as graph branches off the `then` / `else` handles (so editing a
 * node inside a branch propagates through the normal flatten recursion); this
 * node only visualises the condition (read-only in Wave 1b) and replays the 111
 * header + 411/412 terminators verbatim on export → byte-identity for untouched
 * constructs.
 *
 * Ports:
 *   in   (target, top)    — incoming flow
 *   then (source, left)   — body executed when the condition is true
 *   else (source, right)  — body executed when the condition is false
 *   out  (source, bottom) — flow after the branch ends
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_IF_NODE_TYPE, IF_THEN_HANDLE, IF_ELSE_HANDLE } from '../database/eventStructural';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaIfNode(_editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_IF_NODE_TYPE,
      name: 'Conditional Branch',
      icon: '🔀',
      category: 'rmva',
      description: 'RPG Maker "Conditional Branch" (if / else).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [
        { id: IF_THEN_HANDLE, label: 'Then', position: 'left' },
        { id: IF_ELSE_HANDLE, label: 'Else', position: 'right' },
        { id: 'out', label: 'Next', position: 'bottom' }
      ]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '4px';
      main.style.minWidth = '180px';

      const title = document.createElement('div');
      title.textContent = 'If';
      title.style.fontWeight = '600';
      title.style.fontSize = '12px';
      title.style.color = '#e6edf3';
      main.appendChild(title);

      const summary = document.createElement('div');
      const text = asString(params.conditionSummary);
      summary.textContent = text.length > 0 ? text : 'Condition';
      summary.style.fontSize = '11px';
      summary.style.color = '#c9d1d9';
      summary.style.wordBreak = 'break-word';
      main.appendChild(summary);

      const hint = document.createElement('div');
      hint.style.fontSize = '10px';
      hint.style.color = '#8b949e';
      hint.innerHTML = params.hasElse === true
        ? 'Branches: <strong>Then</strong> / <strong>Else</strong>'
        : 'Branch: <strong>Then</strong>';
      main.appendChild(hint);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_IF_NODE_TYPE,
        params: { conditionSummary: asString(params.conditionSummary), hasElse: params.hasElse === true }
      };
    }
  };
}
