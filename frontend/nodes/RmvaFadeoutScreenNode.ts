/**
 * RMVA rich node: Fadeout Screen.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `noParamCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_FADEOUT_SCREEN_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaFadeoutScreenNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_FADEOUT_SCREEN_NODE_TYPE,
    'Fadeout Screen',
    'RPG Maker "Fadeout Screen" (fade the screen out to black).'
  )(editor);
}