import { RMVA_ENEMY_RECOVER_ALL_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_ENEMY_RECOVER_ALL_NODE_TYPE,
  name: 'Enemy Recover All',
  description: 'RPG Maker "Enemy Recover All" for one troop member or all enemies.',
  fields: [{ kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 }]
});
