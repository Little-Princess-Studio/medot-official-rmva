import { RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE,
  name: 'Show Battle Animation',
  description: 'RPG Maker "Show Battle Animation" for one troop member or all enemies.',
  fields: [
    { kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 },
    { kind: 'db-reference', key: 'animationId', label: 'Animation:', fallback: 1, tableId: 'animations' }
  ]
});
