/**
 * RMVA rich node: Change Player Followers.
 *
 * A single on/off flag command; editable-flowchart replacement for the generic
 * passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const OPTIONS = [
  { label: 'Show', value: 0 },
  { label: 'Hide', value: 1 }
];

export default function RmvaChangePlayerFollowersNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE,
    'Change Player Followers',
    'RPG Maker "Change Player Followers" (show or hide the party follower sprites).',
    'visible',
    OPTIONS
  )(editor);
}