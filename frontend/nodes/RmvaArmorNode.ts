/**
 * RMVA rich node: Change Armors (RGSS 128). See {@link createEquipItemNode}.
 */

import { createEquipItemNode } from './equipItemNode';
import { RMVA_ARMOR_NODE_TYPE } from '../database/eventCoalesce';

export default createEquipItemNode({
  type: RMVA_ARMOR_NODE_TYPE,
  name: 'Change Armors',
  icon: '🛡️',
  description: 'RPG Maker "Change Armors" (increase or decrease an armor in the inventory).',
  idLabel: 'Armor:',
  dataTableId: 'armors'
});
