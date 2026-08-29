/**
 * Shared factory for the actor value-change rich nodes: Change HP (311), Change
 * MP (312), Change EXP (315), and Change Level (316). All edit `[actorDesignation,
 * actorId, operation, operandType, operand (, flag)]`. HP carries an extra
 * `allowKnockout` flag; EXP/Level carry a `showLevelUp` flag; MP has no flag.
 *
 * The node edits the actor target (fixed actor id; 0 = whole party), the
 * operation (increase/decrease), and a constant amount. Variable-operand and
 * variable-actor designations are preserved verbatim by the coalescer, so editing
 * these safe fields never corrupts them. See eventCoalesce `changeStatCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

const OPERATION_OPTIONS = [
  { label: 'Increase', value: 0 },
  { label: 'Decrease', value: 1 }
];

const FLAG_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export interface StatNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
  /** Optional boolean flag: `{ key, label }` (e.g. allowKnockout, showLevelUp). */
  flag?: { key: string; label: string };
}

export function createStatNode(config: StatNodeConfig) {
  return function statNode(editor: MedotEditor): MedotPlugin {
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
            // Editing a fixed actor id authors a direct (non-variable) designation.
            params.actorDesignation = 0;
            editor.node.updateParam('actorId', value);
            editor.node.updateParam('actorDesignation', 0);
            markDirty();
          })
        );

        main.appendChild(editor.ui.createLabel('Operation:'));
        main.appendChild(
          editor.ui.createSelect(OPERATION_OPTIONS, asNumber(params.operation, 0), (val) => {
            const value = asNumber(val, 0) === 0 ? 0 : 1;
            params.operation = value;
            editor.node.updateParam('operation', value);
            markDirty();
          })
        );

        main.appendChild(editor.ui.createLabel('Amount:'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.constantValue, 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : 0;
            params.constantValue = value;
            params.operandType = 0;
            editor.node.updateParam('constantValue', value);
            editor.node.updateParam('operandType', 0);
            markDirty();
          })
        );

        if (config.flag !== undefined) {
          const flag = config.flag;
          main.appendChild(editor.ui.createLabel(`${flag.label}:`));
          main.appendChild(
            editor.ui.createSelect(FLAG_OPTIONS, params[flag.key] === true ? 1 : 0, (val) => {
              const value = asNumber(val, 0) === 1;
              params[flag.key] = value;
              editor.node.updateParam(flag.key, value);
              markDirty();
            })
          );
        }

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        const base: Record<string, unknown> = {
          actorDesignation: asNumber(params.actorDesignation, 0),
          actorId: asNumber(params.actorId, 0),
          operation: asNumber(params.operation, 0),
          operandType: asNumber(params.operandType, 0),
          constantValue: asNumber(params.constantValue, 0)
        };
        if (config.flag !== undefined) {
          base[config.flag.key] = params[config.flag.key] === true;
        }
        return { opcode: config.type, params: base };
      }
    };
  };
}
