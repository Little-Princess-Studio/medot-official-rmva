/**
 * RMVA rich node: Change Battle BGM. See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_CHANGE_BATTLE_BGM_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_CHANGE_BATTLE_BGM_NODE_TYPE,
  name: 'Change Battle BGM',
  icon: '?',
  description: 'RPG Maker "Change Battle BGM" (set the music played during battles).'
});