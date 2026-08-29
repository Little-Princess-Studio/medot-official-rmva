import type { TableSchema } from '../../../schema/types';

export const actorSchema: TableSchema = {
  id: 'actors',
  displayName: 'Actors',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'nickname', label: 'Nickname', type: 'string' },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'classId', label: 'Class', type: 'ref', ref: { table: 'classes', idField: 'id', display: 'name' } },
    { name: 'initialLevel', label: 'Initial Level', type: 'number' },
    { name: 'maxLevel', label: 'Max Level', type: 'number' },
    { name: 'characterName', label: 'Character Name', type: 'string', ui: { widget: 'rmva.character' } },
    { name: 'equips', label: 'Equips', type: 'array', ui: { widget: 'rmva.equips' } },
    { name: 'faceName', label: 'Face Name', type: 'string', ui: { widget: 'rmva.face' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const classSchema: TableSchema = {
  id: 'classes',
  displayName: 'Classes',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'expParams', label: 'EXP Params', type: 'array', ui: { widget: 'rmva.expCurve' } },
    { name: 'learnings', label: 'Learnings', type: 'json', ui: { widget: 'rmva.learnings' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } },
    { name: 'params', label: 'Params (Growth)', type: 'json', ui: { widget: 'rmva.statCurve' } }
  ]
};

export const skillSchema: TableSchema = {
  id: 'skills',
  displayName: 'Skills',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'description', label: 'Description', type: 'string' },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'stypeId', label: 'Skill Type', type: 'number' },
    { name: 'mpCost', label: 'MP Cost', type: 'number' },
    { name: 'tpCost', label: 'TP Cost', type: 'number' },
    { name: 'animationId', label: 'Animation', type: 'ref', ref: { table: 'animations', idField: 'id', display: 'name' } },
    { name: 'scope', label: 'Scope', type: 'number' },
    { name: 'occasion', label: 'Occasion', type: 'number' },
    { name: 'speed', label: 'Speed', type: 'number' },
    { name: 'successRate', label: 'Success Rate', type: 'number' },
    { name: 'repeats', label: 'Repeats', type: 'number' },
    { name: 'tpGain', label: 'TP Gain', type: 'number' },
    { name: 'hitType', label: 'Hit Type', type: 'number' },
    { name: 'iconIndex', label: 'Icon Index', type: 'number', ui: { widget: 'rmva.icon' } },
    { name: 'requiredWtypeId1', label: 'Required Weapon Type 1', type: 'number' },
    { name: 'requiredWtypeId2', label: 'Required Weapon Type 2', type: 'number' },
    { name: 'message1', label: 'Message 1', type: 'string' },
    { name: 'message2', label: 'Message 2', type: 'string' },
    { name: 'damage', label: 'Damage', type: 'json', ui: { widget: 'rmva.damage' } },
    { name: 'effects', label: 'Effects', type: 'json', ui: { widget: 'rmva.effects' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const itemSchema: TableSchema = {
  id: 'items',
  displayName: 'Items',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'description', label: 'Description', type: 'string' },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'itypeId', label: 'Item Type', type: 'number' },
    { name: 'price', label: 'Price', type: 'number' },
    { name: 'consumable', label: 'Consumable', type: 'boolean' },
    { name: 'animationId', label: 'Animation', type: 'ref', ref: { table: 'animations', idField: 'id', display: 'name' } },
    { name: 'scope', label: 'Scope', type: 'number' },
    { name: 'occasion', label: 'Occasion', type: 'number' },
    { name: 'speed', label: 'Speed', type: 'number' },
    { name: 'successRate', label: 'Success Rate', type: 'number' },
    { name: 'repeats', label: 'Repeats', type: 'number' },
    { name: 'tpGain', label: 'TP Gain', type: 'number' },
    { name: 'hitType', label: 'Hit Type', type: 'number' },
    { name: 'iconIndex', label: 'Icon Index', type: 'number', ui: { widget: 'rmva.icon' } },
    { name: 'damage', label: 'Damage', type: 'json', ui: { widget: 'rmva.damage' } },
    { name: 'effects', label: 'Effects', type: 'json', ui: { widget: 'rmva.effects' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const weaponSchema: TableSchema = {
  id: 'weapons',
  displayName: 'Weapons',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'description', label: 'Description', type: 'string' },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'wtypeId', label: 'Weapon Type', type: 'number' },
    { name: 'price', label: 'Price', type: 'number' },
    { name: 'animationId', label: 'Animation', type: 'ref', ref: { table: 'animations', idField: 'id', display: 'name' } },
    { name: 'iconIndex', label: 'Icon Index', type: 'number', ui: { widget: 'rmva.icon' } },
    { name: 'etypeId', label: 'Equipment Type', type: 'number' },
    { name: 'params', label: 'Params', type: 'json', ui: { widget: 'rmva.params' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const armorSchema: TableSchema = {
  id: 'armors',
  displayName: 'Armors',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'description', label: 'Description', type: 'string' },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'atypeId', label: 'Armor Type', type: 'number' },
    { name: 'price', label: 'Price', type: 'number' },
    { name: 'iconIndex', label: 'Icon Index', type: 'number', ui: { widget: 'rmva.icon' } },
    { name: 'etypeId', label: 'Equipment Type', type: 'number' },
    { name: 'params', label: 'Params', type: 'json', ui: { widget: 'rmva.params' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const enemySchema: TableSchema = {
  id: 'enemies',
  displayName: 'Enemies',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'battlerName', label: 'Battler Name', type: 'string', ui: { widget: 'rmva.battler' } },
    { name: 'params', label: 'Params', type: 'json', ui: { widget: 'rmva.params' } },
    { name: 'exp', label: 'EXP', type: 'number' },
    { name: 'gold', label: 'Gold', type: 'number' },
    { name: 'battlerHue', label: 'Battler Hue', type: 'number' },
    { name: 'dropItems', label: 'Drop Items', type: 'json', ui: { widget: 'rmva.drops' } },
    { name: 'actions', label: 'Actions', type: 'json', ui: { widget: 'rmva.enemyActions' } },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } }
  ]
};

export const troopSchema: TableSchema = {
  id: 'troops',
  displayName: 'Troops',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'members', label: 'Members', type: 'json', ui: { widget: 'rmva.troopMembers' } },
    { name: 'pages', label: 'Pages', type: 'json', ui: { widget: 'rmva.troopPages' } }
  ]
};

export const stateSchema: TableSchema = {
  id: 'states',
  displayName: 'States',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'restriction', label: 'Restriction', type: 'number' },
    { name: 'iconIndex', label: 'Icon Index', type: 'number', ui: { widget: 'rmva.icon' } },
    { name: 'priority', label: 'Priority', type: 'number' },
    { name: 'removeAtBattleEnd', label: 'Remove at Battle End', type: 'boolean' },
    { name: 'removeByRestriction', label: 'Remove by Restriction', type: 'boolean' },
    { name: 'autoRemovalTiming', label: 'Auto Removal Timing', type: 'number' },
    { name: 'minTurns', label: 'Min Turns', type: 'number' },
    { name: 'maxTurns', label: 'Max Turns', type: 'number' },
    { name: 'removeByDamage', label: 'Remove by Damage', type: 'boolean' },
    { name: 'chanceByDamage', label: 'Chance by Damage', type: 'number' },
    { name: 'removeByWalking', label: 'Remove by Walking', type: 'boolean' },
    { name: 'stepsToRemove', label: 'Steps to Remove', type: 'number' },
    { name: 'message1', label: 'Message 1', type: 'string' },
    { name: 'message2', label: 'Message 2', type: 'string' },
    { name: 'message3', label: 'Message 3', type: 'string' },
    { name: 'message4', label: 'Message 4', type: 'string' },
    { name: 'features', label: 'Features', type: 'json', ui: { widget: 'rmva.features' } },
    { name: 'description', label: 'Description', type: 'string' }
  ]
};

export const animationSchema: TableSchema = {
  id: 'animations',
  displayName: 'Animations',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'position', label: 'Position', type: 'number' },
    { name: 'animation1Name', label: 'Animation 1 Name', type: 'string', ui: { widget: 'rmva.animationName' } },
    { name: 'animation1Hue', label: 'Animation 1 Hue', type: 'number' },
    { name: 'animation2Name', label: 'Animation 2 Name', type: 'string', ui: { widget: 'rmva.animationName' } },
    { name: 'animation2Hue', label: 'Animation 2 Hue', type: 'number' },
    { name: 'frameMax', label: 'Frame Max', type: 'number' },
    { name: 'frames', label: 'Frames', type: 'json', ui: { widget: 'rmva.animationEditor' } },
    { name: 'timings', label: 'Timings', type: 'json', ui: { widget: 'rmva.json' } }
  ]
};

export const tilesetSchema: TableSchema = {
  id: 'tilesets',
  displayName: 'Tilesets',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'note', label: 'Note', type: 'string' },
    { name: 'mode', label: 'Mode', type: 'number' },
    { name: 'tilesetNames', label: 'Tileset Images', type: 'array', ui: { widget: 'rmva.tilesetNames' } },
    { name: 'flags', label: 'Flags', type: 'json', ui: { widget: 'rmva.json' } }
  ]
};

export const commonEventSchema: TableSchema = {
  id: 'common_events',
  displayName: 'Common Events',
  idField: 'id',
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'name', label: 'Name', type: 'string', required: true },
    { name: 'trigger', label: 'Trigger', type: 'number' },
    { name: 'switchId', label: 'Switch ID', type: 'number' },
    { name: 'list', label: 'List', type: 'json', ui: { widget: 'rmva.commonEvent' } }
  ]
};

export const systemSchema: TableSchema = {
  id: 'system',
  displayName: 'System',
  idField: 'id',
  singleton: true,
  fields: [
    { name: 'id', label: 'ID', type: 'string', required: true },
    { name: 'gameTitle', label: 'Game Title', type: 'string' },
    { name: 'currencyUnit', label: 'Currency Unit', type: 'string' },
    { name: 'versionId', label: 'Version ID', type: 'number' },
    { name: 'elements', label: 'Elements', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'skillTypes', label: 'Skill Types', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'weaponTypes', label: 'Weapon Types', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'armorTypes', label: 'Armor Types', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'switches', label: 'Switches', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'variables', label: 'Variables', type: 'json', ui: { widget: 'rmva.namedList', section: true } },
    { name: 'terms', label: 'Terms', type: 'json', ui: { widget: 'rmva.terms', section: true } },
    { name: 'boat', label: 'Boat', type: 'json', ui: { widget: 'rmva.vehicle', section: true } },
    { name: 'ship', label: 'Ship', type: 'json', ui: { widget: 'rmva.vehicle', section: true } },
    { name: 'airship', label: 'Airship', type: 'json', ui: { widget: 'rmva.vehicle', section: true } },
    { name: 'title1Name', label: 'Title 1 Name', type: 'string' },
    { name: 'title2Name', label: 'Title 2 Name', type: 'string' },
    { name: 'startMapId', label: 'Start Map ID', type: 'number' },
    { name: 'startX', label: 'Start X', type: 'number' },
    { name: 'startY', label: 'Start Y', type: 'number' },
    { name: 'sounds', label: 'Sounds', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'windowTone', label: 'Window Tone', type: 'json', ui: { widget: 'rmva.tone' } },
    { name: 'titleBgm', label: 'Title BGM', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'battleBgm', label: 'Battle BGM', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'battleEndMe', label: 'Battle End ME', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'gameoverMe', label: 'Gameover ME', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'japanese', label: 'Japanese', type: 'boolean' },
    { name: 'partyMembers', label: 'Party Members', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'optDrawTitle', label: 'Draw Title', type: 'boolean' },
    { name: 'optUseMidi', label: 'Use MIDI', type: 'boolean' },
    { name: 'optTransparent', label: 'Transparent', type: 'boolean' },
    { name: 'optFollowers', label: 'Followers', type: 'boolean' },
    { name: 'optSlipDeath', label: 'Slip Death', type: 'boolean' },
    { name: 'optFloorDeath', label: 'Floor Death', type: 'boolean' },
    { name: 'optDisplayTp', label: 'Display TP', type: 'boolean' },
    { name: 'optExtraExp', label: 'Extra EXP', type: 'boolean' },
    { name: 'testBattlers', label: 'Test Battlers', type: 'json', ui: { widget: 'rmva.json' } },
    { name: 'testTroopId', label: 'Test Troop', type: 'ref', ref: { table: 'troops', idField: 'id', display: 'name' } },
    { name: 'battleback1Name', label: 'Battleback 1', type: 'string' },
    { name: 'battleback2Name', label: 'Battleback 2', type: 'string' },
    { name: 'battlerName', label: 'Battler Name', type: 'string', ui: { widget: 'rmva.battler' } },
    { name: 'battlerHue', label: 'Battler Hue', type: 'number' },
    { name: 'editMapId', label: 'Edit Map', type: 'number' }
  ]
};

export const rmvaSchemas: TableSchema[] = [
  actorSchema,
  classSchema,
  skillSchema,
  itemSchema,
  weaponSchema,
  armorSchema,
  enemySchema,
  troopSchema,
  stateSchema,
  animationSchema,
  tilesetSchema,
  commonEventSchema,
  systemSchema
];
