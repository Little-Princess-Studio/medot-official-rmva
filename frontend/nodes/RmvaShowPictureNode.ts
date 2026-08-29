/**
 * RMVA rich node: Show Picture (RGSS 231).
 *
 * Carries `[id, name, origin, designation, x, y, zoomX, zoomY, opacity, blend]`,
 * all plain numbers/strings. `designation` 0 = direct position, 1 = variable ids.
 * See eventCoalesce `showPictureCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SHOW_PICTURE_NODE_TYPE } from '../database/eventCoalesce';
import { createAssetPickerInput } from './assetPickerInput';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const ORIGIN_OPTIONS = [
  { label: 'Upper Left', value: 0 },
  { label: 'Center', value: 1 }
];

const DESIGNATION_OPTIONS = [
  { label: 'Direct', value: 0 },
  { label: 'Variable', value: 1 }
];

const BLEND_OPTIONS = [
  { label: 'Normal', value: 0 },
  { label: 'Add', value: 1 },
  { label: 'Subtract', value: 2 }
];

export default function RmvaShowPictureNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SHOW_PICTURE_NODE_TYPE,
      name: 'Show Picture',
      icon: '🖼️',
      category: 'rmva',
      description: 'RPG Maker "Show Picture" (display an image with position, zoom, opacity, and blend).',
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
      main.style.minWidth = '190px';

      main.appendChild(editor.ui.createLabel('Picture Number:'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.pictureId, 1)), (val) => setNumber('pictureId', val, 1))
      );

      main.appendChild(editor.ui.createLabel('Image Name:'));
      main.appendChild(
        createAssetPickerInput({ subfolder: 'Pictures', value: firstString(params.name), onChange: (val) => {
          params.name = val;
          editor.node.updateParam('name', val);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Origin:'));
      main.appendChild(
        editor.ui.createSelect(ORIGIN_OPTIONS, asNumber(params.origin, 0), (val) => {
          const value = asNumber(val, 0) === 1 ? 1 : 0;
          params.origin = value;
          editor.node.updateParam('origin', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Position:'));
      main.appendChild(
        editor.ui.createSelect(DESIGNATION_OPTIONS, asNumber(params.designation, 0), (val) => {
          const value = asNumber(val, 0) === 1 ? 1 : 0;
          params.designation = value;
          editor.node.updateParam('designation', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('X (or variable id):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.x, 0)), (val) => setNumber('x', val, 0)));

      main.appendChild(editor.ui.createLabel('Y (or variable id):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.y, 0)), (val) => setNumber('y', val, 0)));

      main.appendChild(editor.ui.createLabel('Zoom X %:'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.zoomX, 100)), (val) => setNumber('zoomX', val, 100)));

      main.appendChild(editor.ui.createLabel('Zoom Y %:'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.zoomY, 100)), (val) => setNumber('zoomY', val, 100)));

      main.appendChild(editor.ui.createLabel('Opacity (0-255):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.opacity, 255)), (val) => setNumber('opacity', val, 255)));

      main.appendChild(editor.ui.createLabel('Blend:'));
      main.appendChild(
        editor.ui.createSelect(BLEND_OPTIONS, asNumber(params.blend, 0), (val) => {
          const value = Math.min(2, Math.max(0, asNumber(val, 0)));
          params.blend = value;
          editor.node.updateParam('blend', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SHOW_PICTURE_NODE_TYPE,
        params: {
          pictureId: asNumber(params.pictureId, 1),
          name: firstString(params.name),
          origin: asNumber(params.origin, 0),
          designation: asNumber(params.designation, 0),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0),
          zoomX: asNumber(params.zoomX, 100),
          zoomY: asNumber(params.zoomY, 100),
          opacity: asNumber(params.opacity, 255),
          blend: asNumber(params.blend, 0)
        }
      };
    }
  };
}
