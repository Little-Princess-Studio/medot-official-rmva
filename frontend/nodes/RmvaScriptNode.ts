/** RMVA rich node: Script (RGSS 355 with pre-grouped 655 continuation rows). */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SCRIPT_NODE_TYPE } from '../database/eventCoalesce';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaScriptNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SCRIPT_NODE_TYPE,
      name: 'Script',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker embedded-Ruby script command (355/655).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '220px';

      main.appendChild(editor.ui.createLabel('Script:'));
      main.appendChild(
        editor.ui.createTextarea(asString(params.text), (val) => {
          params.text = val;
          editor.node.updateParam('text', val);
          params.__rmvaDirty = true;
          editor.node.updateParam('__rmvaDirty', true);
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SCRIPT_NODE_TYPE,
        params: { text: asString(params.text) }
      };
    }
  };
}
