/**
 * RMVA rich node: Abort Battle.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_ABORT_BATTLE_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaAbortBattleNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_ABORT_BATTLE_NODE_TYPE,
    'Abort Battle',
    'RPG Maker "Abort Battle" (end the current battle immediately).'
  )(editor);
}