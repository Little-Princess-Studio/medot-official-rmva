/**
 * RMVA rich node: Change Victory ME. See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_CHANGE_VICTORY_ME_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_CHANGE_VICTORY_ME_NODE_TYPE,
  name: 'Change Victory ME',
  icon: '?',
  description: 'RPG Maker "Change Victory ME" (set the music effect played on battle victory).'
});