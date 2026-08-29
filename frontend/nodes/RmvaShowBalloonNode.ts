/**
 * RMVA rich node: Show Balloon Icon (see eventCoalesce `targetIdWaitCoalescer`).
 *
 * Editable-flowchart replacement for the generic passthrough; byte-identity holds
 * via the retained origin command.
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_SHOW_BALLOON_NODE_TYPE } from '../database/eventCoalesce';
import { makeTargetIdWaitNode } from './targetIdWaitNodeBuilder';

export default function RmvaShowBalloonNode(editor: MedotEditor): MedotPlugin {
  return makeTargetIdWaitNode(
    RMVA_SHOW_BALLOON_NODE_TYPE,
    'Show Balloon Icon',
    'RPG Maker "Show Balloon Icon" (show a balloon icon over a character).',
    'balloonId',
    'Balloon id:'
  )(editor);
}