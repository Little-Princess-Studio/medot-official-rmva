import { RMVA_ENEMY_TRANSFORM_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_ENEMY_TRANSFORM_NODE_TYPE,
  name: 'Enemy Transform',
  description: 'RPG Maker "Enemy Transform" into a different database enemy.',
  fields: [
    { kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 },
    { kind: 'db-reference', key: 'newEnemyId', label: 'New enemy:', fallback: 1, tableId: 'enemies' }
  ]
});
