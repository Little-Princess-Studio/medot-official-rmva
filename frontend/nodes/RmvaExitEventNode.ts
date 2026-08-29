/**
 * RMVA rich node: Exit Event Processing.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_EXIT_EVENT_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaExitEventNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_EXIT_EVENT_NODE_TYPE,
    'Exit Event Processing',
    'RPG Maker "Exit Event Processing" (stop running the rest of this event page).'
  )(editor);
}