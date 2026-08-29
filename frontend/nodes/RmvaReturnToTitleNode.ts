/**
 * RMVA rich node: Return to Title Screen.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_RETURN_TO_TITLE_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaReturnToTitleNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_RETURN_TO_TITLE_NODE_TYPE,
    'Return to Title Screen',
    'RPG Maker "Return to Title Screen".'
  )(editor);
}