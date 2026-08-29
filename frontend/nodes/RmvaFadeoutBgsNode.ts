/**
 * RMVA rich node: Fadeout BGS (RGSS 246). See {@link createAudioFadeNode}.
 */

import { createAudioFadeNode } from './audioFadeNode';
import { RMVA_FADEOUT_BGS_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioFadeNode({
  type: RMVA_FADEOUT_BGS_NODE_TYPE,
  name: 'Fadeout BGS',
  icon: '🔊',
  description: 'RPG Maker "Fadeout BGS" (fade out the background sound over N seconds).'
});
