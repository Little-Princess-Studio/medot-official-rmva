/**
 * RMVA rich node: Change Parameters (RGSS 317).
 *
 * Editable replacement for the generic passthrough. Edits the actor, the target
 * parameter, the operation, and a constant amount; edits mark `__rmvaDirty` so the
 * export boundary regenerates a fresh 317. A VARIABLE operand is preserved
 * verbatim on round-trip (see eventCoalesce `changeParametersCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_PARAMETERS_NODE_TYPE } from '../database/eventCoalesce';

const DESIGNATION_OPTIONS = [
  { label: 'Fixed Actor', value: 0 },
  { label: 'By Variable', value: 1 }
];

const PARAM_OPTIONS = [
  { label: 'Max HP', value: 0 },
  { label: 'Max MP', value: 1 },
  { label: 'Attack', value: 2 },
  { label: 'Defense', value: 3 },
  { label: 'M.Attack', value: 4 },
  { label: 'M.Defense', value: 5 },
  { label: 'Agility', value: 6 },
  { label: 'Luck', value: 7 }
];

const OPERATION_OPTIONS = [
  { label: 'Increase', value: 0 },
  { label: 'Decrease', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaChangeParametersNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_CHANGE_PARAMETERS_NODE_TYPE,
      name: 'Change Parameters',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Change Parameters" (raise or lower an actor stat).',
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

      const selectField = (
        label: string,
        key: string,
        options: readonly { label: string; value: number }[],
        fallback: number
      ): void => {
        main.appendChild(editor.ui.createLabel(label));
        main.appendChild(
          editor.ui.createSelect([...options], asNumber(params[key], fallback), (val) => {
            const value = asNumber(val, fallback);
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      selectField('Actor designation:', 'actorDesignation', DESIGNATION_OPTIONS, 0);

      main.appendChild(editor.ui.createLabel('Actor id (or variable id):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.actorId, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.actorId = value;
          editor.node.updateParam('actorId', value);
          markDirty();
        })
      );

      selectField('Parameter:', 'paramId', PARAM_OPTIONS, 0);
      selectField('Operation:', 'operation', OPERATION_OPTIONS, 0);

      main.appendChild(editor.ui.createLabel('Amount (constant):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.constantValue, 0)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 0;
          params.constantValue = value;
          // Editing the amount authors a constant operand.
          params.operandType = 0;
          editor.node.updateParam('constantValue', value);
          editor.node.updateParam('operandType', 0);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_CHANGE_PARAMETERS_NODE_TYPE,
        params: {
          actorDesignation: asNumber(params.actorDesignation, 0),
          actorId: asNumber(params.actorId, 0),
          paramId: asNumber(params.paramId, 0),
          operation: asNumber(params.operation, 0),
          operandType: asNumber(params.operandType, 0),
          constantValue: asNumber(params.constantValue, 0)
        }
      };
    }
  };
}
