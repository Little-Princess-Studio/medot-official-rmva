/**
 * Shared factory for the audio-fade rich nodes: Fadeout BGM (242) and Fadeout BGS
 * (246). Both carry `[seconds]` — a fade duration. See eventCoalesce
 * `audioFadeCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export interface AudioFadeNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
}

export function createAudioFadeNode(config: AudioFadeNodeConfig) {
  return function audioFadeNode(editor: MedotEditor): MedotPlugin {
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
        main.style.minWidth = '170px';

        main.appendChild(editor.ui.createLabel('Fade Time (seconds):'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.seconds, 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? Math.max(0, next) : 0;
            params.seconds = value;
            params.__rmvaDirty = true;
            editor.node.updateParam('seconds', value);
            editor.node.updateParam('__rmvaDirty', true);
          })
        );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return {
          opcode: config.type,
          params: { seconds: asNumber(params.seconds, 0) }
        };
      }
    };
  };
}
