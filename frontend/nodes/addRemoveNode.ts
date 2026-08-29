/**
 * Shared factory for the actor add/remove rich nodes: Change State (313) and
 * Change Skills (318). Both edit `[actorDesignation, actorId, operation, dataId]`
 * where operation is 0 = add/learn, 1 = remove/forget.
 *
 * The node edits the actor target (fixed actor id; 0 = whole party), the
 * operation, and the state/skill id. The variable actor designation is preserved
 * verbatim by the coalescer on untouched round-trips. See eventCoalesce
 * `actorAddRemoveCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { createDbRefSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export interface AddRemoveNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
  /** Label for the operation select's two options, e.g. `['Add', 'Remove']`. */
  operationLabels: [string, string];
  /** Label for the data-id input, e.g. `'State ID:'`. */
  dataIdLabel: string;
  dataTableId?: string;
}

export function createAddRemoveNode(config: AddRemoveNodeConfig) {
  const operationOptions = [
    { label: config.operationLabels[0], value: 0 },
    { label: config.operationLabels[1], value: 1 }
  ];

  return function addRemoveNode(editor: MedotEditor): MedotPlugin {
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
        const markDirty = (): void => {
          params.__rmvaDirty = true;
          editor.node.updateParam('__rmvaDirty', true);
        };

        const main = document.createElement('div');
        main.style.display = 'flex';
        main.style.flexDirection = 'column';
        main.style.gap = '6px';
        main.style.minWidth = '180px';

        main.appendChild(editor.ui.createLabel('Actor ID (0 = party):'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.actorId, 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : 0;
            params.actorId = value;
            params.actorDesignation = 0;
            editor.node.updateParam('actorId', value);
            editor.node.updateParam('actorDesignation', 0);
            markDirty();
          })
        );

        main.appendChild(editor.ui.createLabel('Operation:'));
        main.appendChild(
          editor.ui.createSelect(operationOptions, asNumber(params.operation, 0), (val) => {
            const value = asNumber(val, 0) === 0 ? 0 : 1;
            params.operation = value;
            editor.node.updateParam('operation', value);
            markDirty();
          })
        );

      main.appendChild(editor.ui.createLabel(config.dataIdLabel));
      main.appendChild(
        config.dataTableId === undefined
          ? editor.ui.createInput(String(asNumber(params.dataId, 1)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 1;
          params.dataId = value;
          editor.node.updateParam('dataId', value);
          markDirty();
          })
          : createDbRefSelect({ tableId: config.dataTableId, value: asNumber(params.dataId, 1), valueKind: 'number', onChange: (value) => {
              params.dataId = value;
              editor.node.updateParam('dataId', value);
              markDirty();
            } })
      );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return {
          opcode: config.type,
          params: {
            actorDesignation: asNumber(params.actorDesignation, 0),
            actorId: asNumber(params.actorId, 0),
            operation: asNumber(params.operation, 0),
            dataId: asNumber(params.dataId, 1)
          }
        };
      }
    };
  };
}
