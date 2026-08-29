/**
 * RMVA rich node: Control Variables (RGSS 122).
 *
 * Editable replacement for the generic passthrough on a Control Variables
 * command. The operand is variable-arity by `operandKind`:
 *   0 constant -> a single value (editable here)
 *   1 variable / 2 random / 3 game data / 4 script -> preserved verbatim
 *
 * The node always edits the SAFE common fields (variable id range + operation).
 * It exposes a constant-value input only when operandKind === 0; for the other
 * kinds it shows a read-only operand summary, so editing the range/operation can
 * never corrupt a random/game-data/script operand (the coalescer replays the
 * preserved operand tail). Edits mark `__rmvaDirty` (see eventCoalesce
 * `variableCoalescer`).
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_VARIABLE_NODE_TYPE } from '../database/eventCoalesce';
import { createSwitchVarSelect } from './dbRefSelect';

const OPERATION_OPTIONS = [
  { label: 'Set =', value: 0 },
  { label: 'Add +', value: 1 },
  { label: 'Sub -', value: 2 },
  { label: 'Mul ×', value: 3 },
  { label: 'Div ÷', value: 4 },
  { label: 'Mod %', value: 5 }
];

const OPERAND_KIND_LABEL: Readonly<Record<number, string>> = {
  0: 'Constant',
  1: 'Variable',
  2: 'Random',
  3: 'Game Data',
  4: 'Script'
};

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export default function RmvaVariableNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_VARIABLE_NODE_TYPE,
      name: 'Control Variables',
      icon: '🔢',
      category: 'rmva',
      description: 'RPG Maker "Control Variables" (assign/operate on a variable range).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        editor.node.updateParam('__rmvaDirty', true);
      };

      const numberField = (label: string, key: string, fallback: number): void => {
        main.appendChild(editor.ui.createLabel(label));
        main.appendChild(key === 'startId' || key === 'endId'
          ? createSwitchVarSelect({ kind: 'variables', value: asNumber(params[key], fallback), valueKind: 'number', onChange: (value) => {
              params[key] = value;
              editor.node.updateParam(key, value);
              markDirty();
            } })
          : editor.ui.createInput(String(asNumber(params[key], fallback)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : fallback;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          }));
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '180px';

      numberField('First Variable:', 'startId', 1);
      numberField('Last Variable:', 'endId', asNumber(params.startId, 1));

      main.appendChild(editor.ui.createLabel('Operation:'));
      main.appendChild(
        editor.ui.createSelect(OPERATION_OPTIONS, asNumber(params.operationType, 0), (val) => {
          const value = asNumber(val, 0);
          params.operationType = value;
          editor.node.updateParam('operationType', value);
          markDirty();
        })
      );

      const operandKind = asNumber(params.operandKind, 0);
      if (operandKind === 0) {
        numberField('Constant:', 'constantValue', 0);
      } else {
        // Non-constant operands are preserved verbatim; show a read-only summary.
        const summary = document.createElement('div');
        summary.textContent = `Operand: ${OPERAND_KIND_LABEL[operandKind] ?? 'Unknown'} (preserved)`;
        summary.style.fontSize = '10px';
        summary.style.color = '#8b949e';
        main.appendChild(summary);
      }

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_VARIABLE_NODE_TYPE,
        params: {
          startId: asNumber(params.startId, 1),
          endId: asNumber(params.endId, asNumber(params.startId, 1)),
          operationType: asNumber(params.operationType, 0),
          operandKind: asNumber(params.operandKind, 0),
          constantValue: asNumber(params.constantValue, 0)
        }
      };
    }
  };
}
