/**
 * RMVA rich node: Loop (RGSS 112 / 413).
 *
 * Branching node with a single `loopBody` output handle, matching the
 * {@link loopCoalescer} structural folding in eventStructural.ts. The loop body
 * lives as a graph branch off `loopBody` (so editing a node inside the loop
 * propagates through the normal flatten recursion); this node replays the 112
 * header + 413 terminator verbatim on export → byte-identity for untouched loops.
 *
 * Ports:
 *   in       (target, top)    — incoming flow
 *   loopBody (source, right)  — the repeated body
 *   out      (source, bottom) — flow after the loop is broken (113 Break Loop)
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_LOOP_NODE_TYPE, LOOP_BODY_HANDLE } from '../database/eventStructural';

export default function RmvaLoopNode(_editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_LOOP_NODE_TYPE,
      name: 'Loop',
      icon: '🔁',
      category: 'rmva',
      description: 'RPG Maker "Loop" (repeats its body until Break Loop).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [
        { id: LOOP_BODY_HANDLE, label: 'Body', position: 'right' },
        { id: 'out', label: 'Next', position: 'bottom' }
      ]
    },

    render(container: HTMLElement, _context: NodeContext) {
      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '4px';
      main.style.minWidth = '160px';

      const title = document.createElement('div');
      title.textContent = 'Loop';
      title.style.fontWeight = '600';
      title.style.fontSize = '12px';
      title.style.color = '#e6edf3';
      main.appendChild(title);

      const hint = document.createElement('div');
      hint.style.fontSize = '10px';
      hint.style.color = '#8b949e';
      hint.innerHTML = 'Repeats <strong>Body</strong> until <em>Break Loop</em>.';
      main.appendChild(hint);

      container.appendChild(main);
    },

    serialize() {
      return { opcode: RMVA_LOOP_NODE_TYPE, params: {} };
    }
  };
}
