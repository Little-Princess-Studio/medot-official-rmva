/**
 * Shared factory for the audio-play rich nodes: Play BGM (241), Play BGS (245),
 * Play ME (249), Play SE (250). Each carries a single `RPG::AudioFile` object with
 * `@name`, `@volume`, `@pitch` ivars. The node edits those three fields; the
 * coalescer preserves the object's class/id and any other ivars verbatim. See
 * eventCoalesce `audioPlayCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export interface AudioPlayNodeConfig {
  type: string;
  name: string;
  icon: string;
  description: string;
}

export function createAudioPlayNode(config: AudioPlayNodeConfig) {
  return function audioPlayNode(editor: MedotEditor): MedotPlugin {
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

        const setNumber = (key: string, val: string, fallback: number): void => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : fallback;
          params[key] = value;
          editor.node.updateParam(key, value);
          markDirty();
        };

        const main = document.createElement('div');
        main.style.display = 'flex';
        main.style.flexDirection = 'column';
        main.style.gap = '6px';
        main.style.minWidth = '180px';

        main.appendChild(editor.ui.createLabel('Track Name:'));
        main.appendChild(
          editor.ui.createInput(firstString(params.name), (val) => {
            params.name = val;
            editor.node.updateParam('name', val);
            markDirty();
          })
        );

        main.appendChild(editor.ui.createLabel('Volume (0-100):'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.volume, 100)), (val) => setNumber('volume', val, 100))
        );

        main.appendChild(editor.ui.createLabel('Pitch (50-150):'));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params.pitch, 100)), (val) => setNumber('pitch', val, 100))
        );

        container.appendChild(main);
      },

      serialize(params: Record<string, unknown>) {
        return {
          opcode: config.type,
          params: {
            name: firstString(params.name),
            volume: asNumber(params.volume, 100),
            pitch: asNumber(params.pitch, 100)
          }
        };
      }
    };
  };
}
