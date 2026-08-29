/**
 * RMVA rich node: Move Picture (RGSS 232).
 *
 * Carries `[id, reserved, origin, designation, x, y, zoomX, zoomY, opacity, blend,
 * duration, wait]` — mirrors Show Picture plus duration/wait. params[1] is unused
 * by the interpreter and preserved verbatim. `designation` 0 = direct, 1 = variable
 * (x/y are variable ids). See eventCoalesce `movePictureCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_MOVE_PICTURE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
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

const WAIT_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

export default function RmvaMovePictureNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_MOVE_PICTURE_NODE_TYPE,
      name: 'Move Picture',
      icon: '↔️',
      category: 'rmva',
      description: 'RPG Maker "Move Picture" (animate a shown picture to a new position, zoom, opacity, and blend).',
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

      const setSelect = (key: string, val: unknown, max: number): void => {
        const value = Math.min(max, Math.max(0, asNumber(val, 0)));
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

      main.appendChild(editor.ui.createLabel('Origin:'));
      main.appendChild(
        editor.ui.createSelect(ORIGIN_OPTIONS, asNumber(params.origin, 0), (val) => setSelect('origin', val, 1))
      );

      main.appendChild(editor.ui.createLabel('Position:'));
      main.appendChild(
        editor.ui.createSelect(DESIGNATION_OPTIONS, asNumber(params.designation, 0), (val) => setSelect('designation', val, 1))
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
        editor.ui.createSelect(BLEND_OPTIONS, asNumber(params.blend, 0), (val) => setSelect('blend', val, 2))
      );

      main.appendChild(editor.ui.createLabel('Duration (frames):'));
      main.appendChild(editor.ui.createInput(String(asNumber(params.duration, 60)), (val) => setNumber('duration', val, 60)));

      main.appendChild(editor.ui.createLabel('Wait for Completion:'));
      main.appendChild(
        editor.ui.createSelect(WAIT_OPTIONS, params.wait === true ? 1 : 0, (val) => {
          const value = asNumber(val, 0) === 1;
          params.wait = value;
          editor.node.updateParam('wait', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_MOVE_PICTURE_NODE_TYPE,
        params: {
          pictureId: asNumber(params.pictureId, 1),
          origin: asNumber(params.origin, 0),
          designation: asNumber(params.designation, 0),
          x: asNumber(params.x, 0),
          y: asNumber(params.y, 0),
          zoomX: asNumber(params.zoomX, 100),
          zoomY: asNumber(params.zoomY, 100),
          opacity: asNumber(params.opacity, 255),
          blend: asNumber(params.blend, 0),
          duration: asNumber(params.duration, 60),
          wait: params.wait === true
        }
      };
    }
  };
}
