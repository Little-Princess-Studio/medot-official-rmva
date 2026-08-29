/**
 * RMVA rich node: Stop SE.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_STOP_SE_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaStopSeNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_STOP_SE_NODE_TYPE,
    'Stop SE',
    'RPG Maker "Stop SE" (stop all currently playing sound effects).'
  )(editor);
}