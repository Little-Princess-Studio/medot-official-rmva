import { RMVA_ENEMY_APPEAR_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_ENEMY_APPEAR_NODE_TYPE,
  name: 'Enemy Appear',
  description: 'RPG Maker "Enemy Appear" for one troop member or all enemies.',
  fields: [{ kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 }]
});
