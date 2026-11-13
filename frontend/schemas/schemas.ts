import type { TableSchema } from '@core/schema/types';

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
    { name: 'timings', label: 'Timings', type: 'json', ui: { widget: 'rmva.animationTimings' } }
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
    { name: 'flags', label: 'Flags', type: 'json', ui: { widget: 'rmva.tilesetFlags' } }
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
    { name: 'sounds', label: 'Sounds', type: 'json', ui: { widget: 'rmva.sounds' } },
    { name: 'windowTone', label: 'Window Tone', type: 'json', ui: { widget: 'rmva.tone' } },
    { name: 'titleBgm', label: 'Title BGM', type: 'json', ui: { widget: 'rmva.audio' } },
    { name: 'battleBgm', label: 'Battle BGM', type: 'json', ui: { widget: 'rmva.audio' } },
    { name: 'battleEndMe', label: 'Battle End ME', type: 'json', ui: { widget: 'rmva.audio' } },
    { name: 'gameoverMe', label: 'Gameover ME', type: 'json', ui: { widget: 'rmva.audio' } },
    { name: 'japanese', label: 'Japanese', type: 'boolean' },
    { name: 'partyMembers', label: 'Party Members', type: 'json', ui: { widget: 'rmva.party' } },
    { name: 'optDrawTitle', label: 'Draw Title', type: 'boolean' },
    { name: 'optUseMidi', label: 'Use MIDI', type: 'boolean' },
    { name: 'optTransparent', label: 'Transparent', type: 'boolean' },
    { name: 'optFollowers', label: 'Followers', type: 'boolean' },
    { name: 'optSlipDeath', label: 'Slip Death', type: 'boolean' },
    { name: 'optFloorDeath', label: 'Floor Death', type: 'boolean' },
    { name: 'optDisplayTp', label: 'Display TP', type: 'boolean' },
    { name: 'optExtraExp', label: 'Extra EXP', type: 'boolean' },
    { name: 'testBattlers', label: 'Test Battlers', type: 'json', ui: { widget: 'rmva.testBattlers' } },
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

const categories = [
  { en: 'Actors and classes', 'zh-CN': '角色与职业', tables: ['actors','classes'] },
  { en: 'Skills and equipment', 'zh-CN': '技能与装备', tables: ['skills','items','weapons','armors','states'] },
  { en: 'Enemies and battles', 'zh-CN': '敌人与战斗', tables: ['enemies','troops'] },
  { en: 'Map resources', 'zh-CN': '地图资源', tables: ['animations','tilesets','common_events'] },
  { en: 'System settings', 'zh-CN': '系统设置', tables: ['system'] }
];
for (const schema of rmvaSchemas) {
  const category = categories.find(category => category.tables.includes(schema.id));
  if (category) schema.ui = { category: { en: category.en, 'zh-CN': category['zh-CN'] }, nativeRecordIds: schema.id !== 'system' };
  if (schema.id !== 'system') {
    const basic = schema.fields.filter(field => !field.ui?.widget && field.name !== 'note').map(field => field.name);
    const composite = schema.fields.filter(field => field.ui?.widget).map(field => field.name);
    schema.ui = { ...schema.ui, groups: [
      { id: 'basic', label: { en: 'Basic information', 'zh-CN': '基本信息' }, fields: basic },
      ...(composite.length ? [{ id: 'details', label: { en: 'Attributes and effects', 'zh-CN': '属性与效果' }, fields: composite }] : []),
      ...(schema.fields.some(field => field.name === 'note') ? [{ id: 'note', label: { en: 'Notes', 'zh-CN': '备注' }, fields: ['note'] }] : [])
    ] };
  }
}
systemSchema.ui = { ...systemSchema.ui, groups: [
  { id:'basic',label:{en:'General','zh-CN':'基本设置'},fields:['gameTitle','currencyUnit','versionId','japanese','optUseMidi','optTransparent','optFollowers','optSlipDeath','optFloorDeath','optDisplayTp','optExtraExp'] },
  { id:'title',label:{en:'Title screen','zh-CN':'标题画面'},fields:['title1Name'] },
  { id:'audio',label:{en:'Audio','zh-CN':'音频'},fields:['titleBgm','battleBgm','battleEndMe','gameoverMe','sounds'] },
  { id:'start',label:{en:'Starting party and position','zh-CN':'初始队伍与位置'},fields:['partyMembers','startMapId'] },
  { id:'types',label:{en:'Types and terms','zh-CN':'类型与术语'},fields:['elements','skillTypes','weaponTypes','armorTypes','switches','variables','terms'] },
  { id:'vehicles',label:{en:'Vehicles','zh-CN':'交通工具'},fields:['boat','ship','airship'] },
  { id:'test',label:{en:'Battle test','zh-CN':'战斗测试'},fields:['testTroopId','battleback1Name','battlerName','testBattlers'] },
  { id:'advanced',label:{en:'Editor data','zh-CN':'编辑器数据'},fields:['id','editMapId','windowTone'] }
] };
const systemWidgets: Readonly<Record<string,string>> = { windowTone:'rmva.tone',title1Name:'rmva.title',titleBgm:'rmva.audio',battleBgm:'rmva.audio',battleEndMe:'rmva.audio',gameoverMe:'rmva.audio',sounds:'rmva.sounds',partyMembers:'rmva.party',startMapId:'rmva.location',testBattlers:'rmva.testBattlers' };
for (const field of systemSchema.fields) if (systemWidgets[field.name]) field.ui = { ...field.ui, widget: systemWidgets[field.name] };
for (const field of systemSchema.fields) if (['battleback1Name','battleback2Name'].includes(field.name)) field.ui = { ...field.ui, widget:'rmva.battleback' };
for (const field of systemSchema.fields) if (['battleback1Name','battlerName'].includes(field.name)) field.ui = { ...field.ui, width: 'full' };
const systemOrder = systemSchema.ui.groups?.flatMap(group => group.fields) ?? [];
systemSchema.fields.sort((a,b) => {
  const rank = (name: string) => systemOrder.includes(name) ? systemOrder.indexOf(name) : systemOrder.length;
  return rank(a.name) - rank(b.name);
});
const testTroop = systemSchema.fields.find(field => field.name === 'testTroopId');
if (testTroop) { testTroop.type = 'ref'; testTroop.ui = { widget: 'rmva.troopRef' }; testTroop.ref = { table:'troops',display:'name' }; }

const group = (id:string,en:string,zh:string,fields:string[]) => ({id,label:{en,'zh-CN':zh},fields});
const perTableGroups: Readonly<Record<string,ReturnType<typeof group>[]>> = {
  actors:[group('basic','Identity and level','身份与等级',['id','name','nickname','classId','initialLevel','maxLevel']),group('appearance','Appearance','角色形象',['characterName','faceName']),group('equipment','Initial equipment','初始装备',['equips']),group('features','Traits','特性',['features']),group('note','Notes','备注',['note'])],
  classes:[group('basic','Identity','基本信息',['id','name']),group('growth','Growth curves','成长曲线',['expParams','params']),group('skills','Learned skills','学习技能',['learnings']),group('features','Traits','特性',['features']),group('note','Notes','备注',['note'])],
  skills:[group('basic','Identity and description','名称与说明',['id','name','iconIndex','description','stypeId']),group('usage','Use and cost','使用与消耗',['scope','occasion','mpCost','tpCost','requiredWtypeId1','requiredWtypeId2','speed','successRate','repeats','tpGain','hitType']),group('effects','Damage and effects','伤害与效果',['damage','effects','features']),group('presentation','Animation and messages','动画与消息',['animationId','message1','message2']),group('note','Notes','备注',['note'])],
  items:[group('basic','Identity and description','名称与说明',['id','name','iconIndex','description','itypeId','price']),group('usage','Use conditions','使用条件',['scope','occasion','consumable','speed','successRate','repeats','tpGain','hitType']),group('effects','Damage and effects','伤害与效果',['damage','effects','features']),group('presentation','Animation','动画表现',['animationId']),group('note','Notes','备注',['note'])],
  weapons:[group('basic','Identity and price','名称与价格',['id','name','iconIndex','description','price','wtypeId','animationId']),group('params','Attributes and traits','属性与特性',['params','features']),group('note','Notes','备注',['note'])],
  armors:[group('basic','Identity and type','名称与类型',['id','name','iconIndex','description','price','atypeId','etypeId']),group('params','Attributes and traits','属性与特性',['params','features']),group('note','Notes','备注',['note'])],
  enemies:[group('basic','Appearance and rewards','形象与奖励',['id','name','battlerName','exp','gold']),group('params','Attributes and traits','属性与特性',['params','features']),group('actions','Action patterns','行动模式',['actions']),group('drops','Drops','掉落物品',['dropItems']),group('note','Notes','备注',['note'])],
  troops:[group('basic','Identity','基本信息',['id','name']),group('members','Enemy formation','敌人编队',['members']),group('events','Battle events','战斗事件',['pages']),group('note','Notes','备注',['note'])],
  states:[group('basic','Identity and rules','名称与限制',['id','name','iconIndex','priority','restriction','description']),group('removal','Removal conditions','解除条件',['autoRemovalTiming','minTurns','maxTurns','removeAtBattleEnd','removeByRestriction','removeByDamage','chanceByDamage','removeByWalking','stepsToRemove']),group('features','Traits','特性',['features']),group('messages','Messages','消息',['message1','message2','message3','message4']),group('note','Notes','备注',['note'])],
  animations:[group('basic','Images and playback','图像与播放',['id','name','animation1Name','animation1Hue','animation2Name','animation2Hue','position']),group('frames','Frames, sound and flash','动画帧、音效与闪烁',['frames'])],
  tilesets:[group('basic','Identity and sheets','名称与图像',['id','name','mode','tilesetNames']),group('passage','Passage and terrain','通行与地形',['flags']),group('note','Notes','备注',['note'])],
  common_events:[group('basic','Trigger','触发条件',['id','name','trigger','switchId']),group('commands','Event commands','事件指令',['list'])]
};
for (const schema of rmvaSchemas) {
  const groups = perTableGroups[schema.id];
  if (!groups) continue;
  const assigned = groups.flatMap(group => group.fields);
  const remaining = schema.fields.filter(field => !assigned.includes(field.name) && !(schema.id === 'animations' && field.name === 'timings')).map(field=>field.name);
  schema.ui = {...schema.ui,groups:groups.filter(group=>group.fields.some(name=>schema.fields.some(field=>field.name===name))).concat(remaining.length?[group('other','Other settings','其他设置',remaining)]:[])};
  for (const field of schema.fields) if (field.name === 'note' || field.name === 'description' || /^message\d$/.test(field.name)) field.ui={...field.ui,widget:'rmva.multiline',width:'full'};
}
for (const field of systemSchema.fields) if (['elements','skillTypes','weaponTypes','armorTypes','switches','variables','terms'].includes(field.name)) field.ui = { ...field.ui, section: true, width: 'full' };
const enumFields: Readonly<Record<string,number[]>> = { scope:[0,1,2,3,4,5,6,7,8,9,10,11],occasion:[0,1,2,3],hitType:[0,1,2],itypeId:[1,2],etypeId:[0,1,2,3,4],restriction:[0,1,2,3,4],autoRemovalTiming:[0,1,2],position:[0,1,2,3],mode:[0,1],trigger:[0,1,2] };
for (const schema of rmvaSchemas) {
  if(schema.id==='system')continue;
  for(const field of schema.fields){
    if(enumFields[field.name])field.ui={...field.ui,widget:'rmva.enum'};
    if(['stypeId','requiredWtypeId1','requiredWtypeId2','wtypeId','atypeId','switchId'].includes(field.name))field.ui={...field.ui,widget:'rmva.systemRef'};
  }
}
