/**
 * RMVA rich node: Change Encounter.
 *
 * A single on/off flag command; editable-flowchart replacement for the generic
 * passthrough. Byte-identity holds via the retained origin command (see
 * eventCoalesce `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_CHANGE_ENCOUNTER_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const OPTIONS = [
  { label: 'Enable', value: 0 },
  { label: 'Disable', value: 1 }
];

export default function RmvaChangeEncounterNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_CHANGE_ENCOUNTER_NODE_TYPE,
    'Change Encounter',
    'RPG Maker "Change Encounter" (enable or disable random encounters).',
    'enabled',
    OPTIONS
  )(editor);
}