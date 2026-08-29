/**
 * RMVA rich node: Change Transparency (RGSS 211).
 *
 * The player transparency toggle: a single on/off flag (0 = transparent,
 * 1 = normal). Editable-flowchart replacement for the generic passthrough;
 * byte-identity holds via the retained origin command (see eventCoalesce
 * `singleFlagCoalescer`).
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_TRANSPARENCY_NODE_TYPE } from '../database/eventCoalesce';
import { makeFlagNode } from './waveANodeBuilders';

const TRANSPARENCY_OPTIONS = [
  { label: 'ON (transparent)', value: 0 },
  { label: 'OFF (normal)', value: 1 }
];

export default function RmvaTransparencyNode(editor: MedotEditor): MedotPlugin {
  return makeFlagNode(
    RMVA_TRANSPARENCY_NODE_TYPE,
    'Change Transparency',
    'RPG Maker "Change Transparency" (toggle the player sprite transparent or normal).',
    'transparency',
    TRANSPARENCY_OPTIONS
  )(editor);
}
