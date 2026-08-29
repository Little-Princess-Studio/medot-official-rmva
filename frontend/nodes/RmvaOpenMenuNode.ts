/**
 * RMVA rich node: Open Menu Screen.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce 
oParamCoalescer).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_OPEN_MENU_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaOpenMenuNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_OPEN_MENU_NODE_TYPE,
    'Open Menu Screen',
    'RPG Maker "Open Menu Screen" (open the main menu).'
  )(editor);
}