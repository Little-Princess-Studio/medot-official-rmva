/**
 * RMVA rich node: Change Menu Access.
 *
 * A single on/off flag command; editable-flowchart replacement for the generic
 * passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_MENU_ACCESS_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const OPTIONS = [
  { label: 'Enable', value: 0 },
  { label: 'Disable', value: 1 }
];

export default function RmvaChangeMenuAccessNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_CHANGE_MENU_ACCESS_NODE_TYPE,
    'Change Menu Access',
    'RPG Maker "Change Menu Access" (enable or disable the menu).',
    'enabled',
    OPTIONS
  )(editor);
}