/**
 * Shared builders for Wave-A RMVA nodes.
 *
 * Wave A covers commands with NO editable payload (Exit Event Processing, Game
 * Over, …) or a single on/off flag (Change Transparency). These would otherwise
 * render as generic `rmva.command` passthroughs. Two builders produce the node
 * factories so each per-command file stays a one-line declaration, mirroring the
 * `noParamCoalescer` / `singleFlagCoalescer` pair in `eventCoalesce`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Build a node factory for a command with no editable parameters. */
export function makeNoParamNode(
  nodeType: string,
  name: string,
  description: string
): (editor: MedotEditor) => MedotPlugin {
  return (_editor: MedotEditor): MedotPlugin => ({
    metadata: {
      type: nodeType,
      name,
      icon: '?',
      category: 'rmva',
      description,
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement) {
      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '150px';
      main.style.color = '#8b949e';
      main.style.fontSize = '12px';
      main.textContent = 'No options.';
      container.appendChild(main);
    },

    serialize() {
      return { opcode: nodeType, params: {} };
    }
  });
}

/** Build a node factory for a command whose only payload is a single 0/1 flag. */
export function makeFlagNode(
  nodeType: string,
  name: string,
  description: string,
  flagKey: string,
  options: readonly { label: string; value: number }[]
): (editor: MedotEditor) => MedotPlugin {
  return (editor: MedotEditor): MedotPlugin => ({
    metadata: {
      type: nodeType,
      name,
      icon: '?',
      category: 'rmva',
      description,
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

      main.appendChild(editor.ui.createLabel(`${name}:`));
      main.appendChild(
        editor.ui.createSelect([...options], asNumber(params[flagKey], 0), (val) => {
          const value = asNumber(val, 0) === 0 ? 0 : 1;
          params[flagKey] = value;
          params.__rmvaDirty = true;
          editor.node.updateParam(flagKey, value);
          editor.node.updateParam('__rmvaDirty', true);
        })
      );
      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return { opcode: nodeType, params: { [flagKey]: asNumber(params[flagKey], 0) === 0 ? 0 : 1 } };
    }
  });
}
