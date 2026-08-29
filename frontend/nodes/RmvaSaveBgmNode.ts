/**
 * RMVA rich node: Save BGM.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_SAVE_BGM_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaSaveBgmNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_SAVE_BGM_NODE_TYPE,
    'Save BGM',
    'RPG Maker "Save BGM" (remember the currently playing BGM).'
  )(editor);
}