import { RMVA_CHANGE_ENEMY_HP_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_ENEMY_HP_NODE_TYPE,
  name: 'Change Enemy HP',
  description: 'RPG Maker "Change Enemy HP" for one troop member or all enemies.',
  fields: [
    { kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 },
    { kind: 'select', key: 'operation', label: 'Operation:', fallback: 0, options: [{ label: 'Increase', value: 0 }, { label: 'Decrease', value: 1 }] },
    { kind: 'number', key: 'constantValue', label: 'Amount:', fallback: 0 },
    { kind: 'boolean-select', key: 'allowKnockout', label: 'Allow knockout:', options: [{ label: 'No', value: 0 }, { label: 'Yes', value: 1 }] }
  ]
});
