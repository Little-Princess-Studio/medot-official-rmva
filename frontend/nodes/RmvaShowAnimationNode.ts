/**
 * RMVA rich node: Show Animation (see eventCoalesce `targetIdWaitCoalescer`).
 *
 * Editable-flowchart replacement for the generic passthrough; byte-identity holds
 * via the retained origin command.
 */

import type { MedotPlugin, MedotEditor } from '@core/plugins/types/sdk';
import { RMVA_SHOW_ANIMATION_NODE_TYPE } from '../database/eventCoalesce';
import { makeTargetIdWaitNode } from './targetIdWaitNodeBuilder';

export default function RmvaShowAnimationNode(editor: MedotEditor): MedotPlugin {
  return makeTargetIdWaitNode(
    RMVA_SHOW_ANIMATION_NODE_TYPE,
    'Show Animation',
    'RPG Maker "Show Animation" (play a battle animation on a character).',
    'animationId',
    'Animation:',
    'animations'
  )(editor);
}
