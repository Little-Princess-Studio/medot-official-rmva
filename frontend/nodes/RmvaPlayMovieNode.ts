/**
 * RMVA rich node: Play Movie (RGSS 261).
 *
 * Editable replacement for the generic passthrough on a Play Movie command.
 * Edits the movie filename (under Movies/); edits mark `__rmvaDirty` so the
 * export boundary regenerates a fresh 261 (see eventCoalesce `playMovieCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_PLAY_MOVIE_NODE_TYPE } from '../database/eventCoalesce';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaPlayMovieNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_PLAY_MOVIE_NODE_TYPE,
      name: 'Play Movie',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Play Movie" (play a movie file from the Movies folder).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '170px';

      main.appendChild(editor.ui.createLabel('Movie filename:'));
      main.appendChild(
        editor.ui.createInput(asString(params.filename), (val) => {
          params.filename = val;
          params.__rmvaDirty = true;
          editor.node.updateParam('filename', val);
          editor.node.updateParam('__rmvaDirty', true);
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return { opcode: RMVA_PLAY_MOVIE_NODE_TYPE, params: { filename: asString(params.filename) } };
    }
  };
}
