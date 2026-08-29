/**
 * RMVA rich node: Fadein Screen.
 *
 * A no-parameter command; the node is an editable-flowchart replacement for the
 * generic passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `noParamCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_FADEIN_SCREEN_NODE_TYPE } from '../database/eventCoalesce';
import { makeNoParamNode } from './waveANodeBuilders';

export default function RmvaFadeinScreenNode(editor: MedotEditor): MedotPlugin {
  return makeNoParamNode(
    RMVA_FADEIN_SCREEN_NODE_TYPE,
    'Fadein Screen',
    'RPG Maker "Fadein Screen" (fade the screen back in from black).'
  )(editor);
}