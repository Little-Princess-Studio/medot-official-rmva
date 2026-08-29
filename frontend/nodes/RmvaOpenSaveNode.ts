/**
 * RMVA rich node: Open Save Screen.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_OPEN_SAVE_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaOpenSaveNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_OPEN_SAVE_NODE_TYPE,
    'Open Save Screen',
    'RPG Maker "Open Save Screen" (open the save menu).'
  )(editor);
}