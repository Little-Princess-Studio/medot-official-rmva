/**
 * RMVA rich node: Change Parallax (RGSS 284).
 *
 * Carries `[name, loopX, loopY, scrollX, scrollY]` — a background image name plus
 * loop flags and scroll speeds. All plain values. See eventCoalesce
 * `parallaxCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_PARALLAX_NODE_TYPE } from '../database/eventCoalesce';
import { createAssetPickerInput } from './assetPickerInput';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const LOOP_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

export default function RmvaParallaxNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_PARALLAX_NODE_TYPE,
      name: 'Change Parallax',
      icon: '🏞️',
      category: 'rmva',
      description: 'RPG Maker "Change Parallax Background" (set the map\'s parallax image, loop, and scroll).',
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

      const loopSelect = (key: string, label: string): void => {
        main.appendChild(editor.ui.createLabel(`${label}:`));
        main.appendChild(
          editor.ui.createSelect(LOOP_OPTIONS, params[key] === true ? 1 : 0, (val) => {
            const value = asNumber(val, 0) === 1;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      const scrollInput = (key: string, label: string): void => {
        main.appendChild(editor.ui.createLabel(`${label}:`));
        main.appendChild(
          editor.ui.createInput(String(asNumber(params[key], 0)), (val) => {
            const next = Number.parseInt(val, 10);
            const value = Number.isFinite(next) ? next : 0;
            params[key] = value;
            editor.node.updateParam(key, value);
            markDirty();
          })
        );
      };

      main.appendChild(editor.ui.createLabel('Image Name:'));
      main.appendChild(
        createAssetPickerInput({ subfolder: 'Parallaxes', value: firstString(params.name), onChange: (val) => {
          params.name = val;
          editor.node.updateParam('name', val);
          markDirty();
        } })
      );

      loopSelect('loopX', 'Loop Horizontally');
      scrollInput('scrollX', 'Scroll X Speed');
      loopSelect('loopY', 'Loop Vertically');
      scrollInput('scrollY', 'Scroll Y Speed');

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_PARALLAX_NODE_TYPE,
        params: {
          name: firstString(params.name),
          loopX: params.loopX === true,
          loopY: params.loopY === true,
          scrollX: asNumber(params.scrollX, 0),
          scrollY: asNumber(params.scrollY, 0)
        }
      };
    }
  };
}
