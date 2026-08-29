/**
 * RMVA node: generic RGSS command passthrough.
 *
 * Wave-0 fallback node that represents ANY `RPG::EventCommand` faithfully without
 * a code-specific editor. It renders a read-only summary (label + code + a
 * compact parameter preview) and carries the origin command verbatim in
 * `params.__rmva`, so the export boundary re-emits it byte-for-byte. Later waves
 * replace specific codes with rich, editable nodes; anything not yet richened
 * keeps round-tripping through this node.
 *
 * Ports are aligned with eventGraph.ts LAYER B handles:
 *   in   (target, top)    — incoming flow
 *   out  (source, bottom) — next sibling in execution order
 *   body (source, right)  — nested block (for openers like 111/102/112/301)
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import type { RmvaEventCommand } from '../eventCommands';
import { eventCommandLabel } from '../database/eventCommandLabels';

export const RMVA_COMMAND_NODE_TYPE = 'rmva.command';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOriginCommand(params: Record<string, unknown>): RmvaEventCommand | null {
  const origin = params.__rmva;
  if (
    isRecord(origin) &&
    typeof origin.code === 'number' &&
    typeof origin.indent === 'number' &&
    Array.isArray(origin.parameters)
  ) {
    return { code: origin.code, indent: origin.indent, parameters: origin.parameters };
  }
  return null;
}

function parameterPreview(command: RmvaEventCommand | null, fallbackCode: number): string {
  if (command === null) return `#${fallbackCode}`;
  try {
    const text = JSON.stringify(command.parameters);
    return text.length > 80 ? `${text.slice(0, 77)}…` : text;
  } catch {
    return '[unserializable parameters]';
  }
}

export default function RmvaCommandNode(_editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_COMMAND_NODE_TYPE,
      name: 'RGSS Command',
      icon: '⚙️',
      category: 'rmva',
      description: 'A raw RPG Maker VX Ace event command (read-only passthrough).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [
        { id: 'out', label: 'Next', position: 'bottom' },
        { id: 'body', label: 'Body', position: 'right' }
      ]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const command = readOriginCommand(params);
      const code = command?.code ?? (typeof params.code === 'number' ? params.code : 0);

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '4px';
      main.style.minWidth = '160px';

      const title = document.createElement('div');
      title.textContent = eventCommandLabel(code);
      title.style.fontWeight = '600';
      title.style.fontSize = '12px';
      title.style.color = '#e6edf3';
      main.appendChild(title);

      const codeLine = document.createElement('div');
      codeLine.textContent = `code ${code}`;
      codeLine.style.fontSize = '10px';
      codeLine.style.color = '#8b949e';
      codeLine.style.fontVariantNumeric = 'tabular-nums';
      main.appendChild(codeLine);

      const preview = document.createElement('code');
      preview.textContent = parameterPreview(command, code);
      preview.style.display = 'block';
      preview.style.fontSize = '10px';
      preview.style.color = '#8b949e';
      preview.style.whiteSpace = 'pre-wrap';
      preview.style.wordBreak = 'break-all';
      main.appendChild(preview);

      container.appendChild(main);
    },

    /**
     * Return the origin command unchanged. The rmva export boundary reads
     * `params.__rmva` directly (LAYER B `flattenLogicFlow`), so this serializer is
     * only a defensive echo for any generic instruction consumer.
     */
    serialize(params: Record<string, unknown>) {
      const command = readOriginCommand(params);
      return {
        opcode: RMVA_COMMAND_NODE_TYPE,
        params: command
          ? { code: command.code, indent: command.indent, parameters: command.parameters }
          : { code: typeof params.code === 'number' ? params.code : 0 }
      };
    }
  };
}
