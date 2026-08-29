/**
 * RMVA rich node: Change Actor Graphic (RGSS 322).
 *
 * Carries `[actorId, characterName, characterIndex, faceName, faceIndex]` — sets
 * an actor's walking sprite and face graphic. Asset names are edited as plain
 * strings (no asset browser). See eventCoalesce `actorGraphicCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_ACTOR_GRAPHIC_NODE_TYPE } from '../database/eventCoalesce';
import { createAssetPickerInput } from './assetPickerInput';
import { createDbRefSelect } from './dbRefSelect';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export default function RmvaActorGraphicNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_ACTOR_GRAPHIC_NODE_TYPE,
      name: 'Change Actor Graphic',
      icon: '🧍',
      category: 'rmva',
      description: 'RPG Maker "Change Actor Graphic" (set an actor\'s sprite and face image).',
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

      const setString = (key: string, val: string): void => {
        params[key] = val;
        editor.node.updateParam(key, val);
        markDirty();
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '190px';

      main.appendChild(editor.ui.createLabel('Actor:'));
      main.appendChild(
        createDbRefSelect({ tableId: 'actors', value: asNumber(params.actorId, 1), valueKind: 'number', onChange: (value) => {
          params.actorId = value;
          editor.node.updateParam('actorId', value);
          markDirty();
        } })
      );

      main.appendChild(editor.ui.createLabel('Character Sheet Name:'));
      main.appendChild(
        createAssetPickerInput({
          subfolder: 'Characters',
          value: firstString(params.characterName),
          onChange: (val) => setString('characterName', val),
          placeholder: 'e.g. Actor1'
        })
      );

      main.appendChild(editor.ui.createLabel('Character Index (0-7):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.characterIndex, 0)), (val) => setNumber('characterIndex', val, 0))
      );

      main.appendChild(editor.ui.createLabel('Face Sheet Name:'));
      main.appendChild(
        createAssetPickerInput({
          subfolder: 'Faces',
          value: firstString(params.faceName),
          onChange: (val) => setString('faceName', val),
          placeholder: 'e.g. Actor1'
        })
      );

      main.appendChild(editor.ui.createLabel('Face Index (0-7):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.faceIndex, 0)), (val) => setNumber('faceIndex', val, 0))
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_ACTOR_GRAPHIC_NODE_TYPE,
        params: {
          actorId: asNumber(params.actorId, 1),
          characterName: firstString(params.characterName),
          characterIndex: asNumber(params.characterIndex, 0),
          faceName: firstString(params.faceName),
          faceIndex: asNumber(params.faceIndex, 0)
        }
      };
    }
  };
}
