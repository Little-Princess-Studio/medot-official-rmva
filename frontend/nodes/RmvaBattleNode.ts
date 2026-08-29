/**
 * RMVA rich node: Battle Processing (RGSS 301 / 601 / 602 / 603 / 604).
 *
 * Branching node with fixed result handles win/escape/lose, matching the
 * {@link battleCoalescer} structural folding. Each result branch is optional; the
 * converter only wires the handles that exist. The 301 header + 60x rows replay
 * verbatim on export → byte-identity for untouched battles; branch bodies live in
 * the graph so editing inside a result branch propagates.
 *
 * Ports:
 *   in     (target, top)
 *   win    (source, left)   — body when the party wins
 *   escape (source, right)  — body when the party escapes
 *   lose   (source, right)  — body when the party is defeated
 *   out    (source, bottom) — flow after the battle ends (604)
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import {
  RMVA_BATTLE_NODE_TYPE,
  BATTLE_WIN_HANDLE,
  BATTLE_ESCAPE_HANDLE,
  BATTLE_LOSE_HANDLE
} from '../database/eventStructural';

export default function RmvaBattleNode(_editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_BATTLE_NODE_TYPE,
      name: 'Battle Processing',
      icon: '⚔️',
      category: 'rmva',
      description: 'RPG Maker "Battle Processing" (win / escape / lose branches).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [
        { id: BATTLE_WIN_HANDLE, label: 'Win', position: 'left' },
        { id: BATTLE_ESCAPE_HANDLE, label: 'Escape', position: 'right' },
        { id: BATTLE_LOSE_HANDLE, label: 'Lose', position: 'right' },
        { id: 'out', label: 'Next', position: 'bottom' }
      ]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '4px';
      main.style.minWidth = '170px';

      const title = document.createElement('div');
      title.textContent = 'Battle Processing';
      title.style.fontWeight = '600';
      title.style.fontSize = '12px';
      title.style.color = '#e6edf3';
      main.appendChild(title);

      const branchLabels: string[] = [];
      if (params.hasWin === true) branchLabels.push('Win');
      if (params.hasEscape === true) branchLabels.push('Escape');
      if (params.hasLose === true) branchLabels.push('Lose');

      const hint = document.createElement('div');
      hint.style.fontSize = '10px';
      hint.style.color = '#8b949e';
      hint.textContent = branchLabels.length > 0 ? `Branches: ${branchLabels.join(' / ')}` : 'No result branches';
      main.appendChild(hint);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_BATTLE_NODE_TYPE,
        params: {
          hasWin: params.hasWin === true,
          hasEscape: params.hasEscape === true,
          hasLose: params.hasLose === true
        }
      };
    }
  };
}
