/**
 * RMVA rich node: Change Name. See {@link makeActorValueNode}.
 *
 * Editable-flowchart replacement for the generic passthrough; byte-identity holds
 * via the retained origin command.
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_NAME_NODE_TYPE } from '../database/eventCoalesce';
import { makeActorValueNode } from './actorValueNodeBuilder';

export default function RmvaChangeNameNode(editor: MedotEditor): MedotPlugin {
  return makeActorValueNode(
    RMVA_CHANGE_NAME_NODE_TYPE,
    'Change Name',
    'RPG Maker "Change Name" (rename an actor).',
    'name',
    'New name:',
    'string'
  )(editor);
}