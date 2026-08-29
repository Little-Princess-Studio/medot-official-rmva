/**
 * RMVA rich node: Tint Picture (RGSS 234).
 *
 * Carries `[pictureId, Tone, duration, wait]`. The Tone object at params[1] is
 * preserved verbatim by the coalescer; the node edits pictureId, duration
 * (frames), and wait. See eventCoalesce `tintPictureCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_TINT_PICTURE_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const WAIT_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

/** Best-effort swatch text from a preserved Ruby Tone object graph. */
function describeTone(colorObject: unknown): string {
  if (typeof colorObject !== 'object' || colorObject === null) return '(preserved)';
  const ivars = (colorObject as { ivars?: unknown }).ivars;
  if (typeof ivars !== 'object' || ivars === null) return '(preserved)';
  const record = ivars as Record<string, unknown>;
  const channel = (key: string): string => {
    const v = record[key];
    return typeof v === 'number' ? String(Math.round(v)) : '?';
  };
  return `R ${channel('@red')} G ${channel('@green')} B ${channel('@blue')}`;
}

export default function RmvaTintPictureNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_TINT_PICTURE_NODE_TYPE,
      name: 'Tint Picture',
      icon: '🖌️',
      category: 'rmva',
      description: 'RPG Maker "Tint Picture" (shift a shown picture\'s tone over N frames).',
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

      main.appendChild(editor.ui.createLabel('Picture Number:'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.pictureId, 1)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? next : 1;
          params.pictureId = value;
          editor.node.updateParam('pictureId', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Tone (preserved):'));
      main.appendChild(editor.ui.createLabel(describeTone(params.__rmvaColorObject)));

      main.appendChild(editor.ui.createLabel('Duration (frames):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.duration, 60)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? Math.max(0, next) : 60;
          params.duration = value;
          editor.node.updateParam('duration', value);
          markDirty();
        })
      );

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
        opcode: RMVA_TINT_PICTURE_NODE_TYPE,
        params: {
          pictureId: asNumber(params.pictureId, 1),
          duration: asNumber(params.duration, 60),
          wait: params.wait === true
        }
      };
    }
  };
}
