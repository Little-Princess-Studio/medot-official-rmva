/**
 * RMVA rich node: Change Save Access.
 *
 * A single on/off flag command; editable-flowchart replacement for the generic
 * passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const OPTIONS = [
  { label: 'Enable', value: 0 },
  { label: 'Disable', value: 1 }
];

export default function RmvaChangeSaveAccessNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE,
    'Change Save Access',
    'RPG Maker "Change Save Access" (enable or disable saving).',
    'enabled',
    OPTIONS
  )(editor);
}