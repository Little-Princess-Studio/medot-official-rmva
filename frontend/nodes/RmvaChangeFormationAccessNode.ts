/**
 * RMVA rich node: Change Formation Access.
 *
 * A single on/off flag command; editable-flowchart replacement for the generic
 * passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const OPTIONS = [
  { label: 'Enable', value: 0 },
  { label: 'Disable', value: 1 }
];

export default function RmvaChangeFormationAccessNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE,
    'Change Formation Access',
    'RPG Maker "Change Formation Access" (enable or disable party formation).',
    'enabled',
    OPTIONS
  )(editor);
}