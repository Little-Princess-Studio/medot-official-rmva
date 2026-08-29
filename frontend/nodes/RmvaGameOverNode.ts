/**
 * RMVA rich node: Game Over.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_GAME_OVER_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaGameOverNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_GAME_OVER_NODE_TYPE,
    'Game Over',
    'RPG Maker "Game Over" (go to the game over screen).'
  )(editor);
}