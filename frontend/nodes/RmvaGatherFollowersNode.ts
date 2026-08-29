/**
 * RMVA rich node: Gather Followers.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_GATHER_FOLLOWERS_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaGatherFollowersNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_GATHER_FOLLOWERS_NODE_TYPE,
    'Gather Followers',
    'RPG Maker "Gather Followers" (move party followers onto the leader).'
  )(editor);
}