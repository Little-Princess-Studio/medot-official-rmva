/**
 * RMVA rich node: Comment (RGSS 108 + 408×N).
 *
 * Editable replacement for the generic passthrough on Comment runs. Comments are
 * authoring-only annotations (the interpreter ignores them), so this node is a
 * simple multi-line textarea. Edits mark `__rmvaDirty` so export regenerates a
 * fresh 108+408 run (see eventCoalesce `commentCoalescer.expand`); untouched
 * nodes keep `__rmvaRun` and round-trip byte-identically.
 *
 * Single input (`in`, top) + single output (`out`, bottom) — Comment is linear.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_COMMENT_NODE_TYPE } from '../database/eventCoalesce';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaCommentNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_COMMENT_NODE_TYPE,
      name: 'Comment',
      icon: '📝',
      category: 'rmva',
      description: 'RPG Maker "Comment" annotation (editable, not executed).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '200px';

      main.appendChild(editor.ui.createLabel('Comment:'));
      const textarea = editor.ui.createTextarea(
        asString(params.text),
        (value) => {
          params.text = value;
          params.__rmvaDirty = true;
          editor.node.updateParam('text', value);
          editor.node.updateParam('__rmvaDirty', true);
        },
        { rows: 2, placeholder: 'Comment…' }
      );
      main.appendChild(textarea);

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_COMMENT_NODE_TYPE,
        params: { text: asString(params.text) }
      };
    }
  };
}
