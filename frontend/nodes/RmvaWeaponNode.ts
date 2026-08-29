/**
 * RMVA rich node: Change Weapons (RGSS 127). See {@link createEquipItemNode}.
 */

import { createEquipItemNode } from './equipItemNode';
import { RMVA_WEAPON_NODE_TYPE } from '../database/eventCoalesce';

export default createEquipItemNode({
  type: RMVA_WEAPON_NODE_TYPE,
  name: 'Change Weapons',
  icon: '⚔️',
  description: 'RPG Maker "Change Weapons" (increase or decrease a weapon in the inventory).',
  idLabel: 'Weapon:',
  dataTableId: 'weapons'
});
