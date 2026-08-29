/**
 * Shared factory for the label-name rich nodes: Label (118) and Jump to Label
 * (119). Both edit a single `name` string. See eventCoalesce `labelCoalescer` /
 * `jumpCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export interface LabelNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
  fieldLabel: string;
}

export function createLabelNode(config: LabelNodeConfig) {
  return function labelNode(editor: MedotEditor): MedotPlugin {
    return {
      metadata: {
        type: config.type,
        name: config.name,
        icon: config.icon,
        category: 'rmva',
        description: config.description,
        inputs: [{ id: 'in', label: 'In', position: 'top' }],
        outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
      },

      render(container: HTMLElement, context: NodeContext) {
        const params = context.params;

        const main = document.createElement('div');
        main.style.display = 'flex';
        main.style.flexDirection = 'column';
        main.style.gap = '6px';
        main.style.minWidth = '160px';

        main.appendChild(editor.ui.createLabel(config.fieldLabel));
        main.appendChild(
          editor.ui.createInput(
            asString(params.name),
            (val) => {
              params.name = val;
              params.__rmvaDirty = true;
              editor.node.updateParam('name', val);
              editor.node.updateParam('__rmvaDirty', true);
            },
            { placeholder: 'label name' }
          )
        );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return { opcode: config.type, params: { name: asString(params.name) } };
      }
    };
  };
}
