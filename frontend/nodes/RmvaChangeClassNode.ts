/**
 * RMVA rich node: Change Class. See {@link makeActorValueNode}.
 *
 * Editable-flowchart replacement for the generic passthrough; byte-identity holds
 * via the retained origin command.
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_CLASS_NODE_TYPE } from '../database/eventCoalesce';
import { makeActorValueNode } from './actorValueNodeBuilder';

export default function RmvaChangeClassNode(editor: MedotEditor): MedotPlugin {
  return makeActorValueNode(
    RMVA_CHANGE_CLASS_NODE_TYPE,
    'Change Class',
    'RPG Maker "Change Class" (switch an actor to another class).',
    'classId',
    'Class:',
    'number',
    'classes'
  )(editor);
}
