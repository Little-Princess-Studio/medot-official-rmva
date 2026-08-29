/**
 * RMVA rich node: Break Loop.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_BREAK_LOOP_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaBreakLoopNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_BREAK_LOOP_NODE_TYPE,
    'Break Loop',
    'RPG Maker "Break Loop" (exit the nearest enclosing loop).'
  )(editor);
}