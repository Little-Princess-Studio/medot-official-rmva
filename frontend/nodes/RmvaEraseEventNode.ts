/**
 * RMVA rich node: Erase Event.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `noParamCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_ERASE_EVENT_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaEraseEventNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_ERASE_EVENT_NODE_TYPE,
    'Erase Event',
    'RPG Maker "Erase Event" (temporarily remove this event for the rest of the map visit).'
  )(editor);
}