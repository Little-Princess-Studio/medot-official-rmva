/**
 * RMVA rich node: Change Nickname. See {@link makeActorValueNode}.
 *
 * Editable-flowchart replacement for the generic passthrough; byte-identity holds
 * via the retained origin command.
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_NICKNAME_NODE_TYPE } from '../database/eventCoalesce';
import { makeActorValueNode } from './actorValueNodeBuilder';

export default function RmvaChangeNicknameNode(editor: MedotEditor): MedotPlugin {
  return makeActorValueNode(
    RMVA_CHANGE_NICKNAME_NODE_TYPE,
    'Change Nickname',
    'RPG Maker "Change Nickname" (set an actor nickname).',
    'nickname',
    'New nickname:',
    'string'
  )(editor);
}