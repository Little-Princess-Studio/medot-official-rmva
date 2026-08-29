/**
 * RMVA rich node: Resume BGM.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_RESUME_BGM_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaResumeBgmNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_RESUME_BGM_NODE_TYPE,
    'Resume BGM',
    'RPG Maker "Resume BGM" (replay the saved BGM).'
  )(editor);
}