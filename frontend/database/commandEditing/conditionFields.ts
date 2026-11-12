import { type CommandFieldContext, type CommandFieldDefinition, type CommandField, options, text, selectField, refField, numberField, textField, onOff, operandOptions, directionOptions } from './types';

const DEFAULTS: Readonly<Record<number, readonly unknown[]>> = { 0: [0,1,0], 1: [1,1,0,0,0], 2: [2,'A',0], 3: [3,60,0], 4: [4,1,0], 5: [5,0,0], 6: [6,0,2], 7: [7,0,0], 8: [8,1], 9: [9,1,false], 10: [10,1,false], 11: [11,11], 12: [12,''], 13: [13,0] };
export function conditionFields({ command, locale }: CommandFieldContext): CommandFieldDefinition | undefined {
  if (command.code !== 111) return undefined;
  const p = command.parameters;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const fields: CommandField[] = [selectField(0, t('Condition', '条件'), options(locale, ['Switch|开关', 'Variable|变量比较', 'Self switch|独立开关', 'Timer|计时器', 'Actor|角色', 'Enemy|敌人', 'Character direction|角色朝向', 'Gold|金钱', 'Possess item|持有物品', 'Possess weapon|持有武器', 'Possess armor|持有防具', 'Button pressed|按键按下', 'Script|脚本', 'Vehicle|乘坐交通工具']))];
  switch (p[0]) {
    case 0: fields.push(refField(1,t('Switch','开关'),'switches'),selectField(2,t('State','状态'),onOff(locale))); break;
    case 1: fields.push(refField(1,t('Variable','变量'),'variables'),selectField(2,t('Compare with','比较值来源'),operandOptions(locale)),p[2] === 1 ? refField(3,t('Variable','比较变量'),'variables') : numberField(3,t('Value','比较值')),selectField(4,t('Comparison','比较方式'),options(locale,['=|等于','≥|大于等于','≤|小于等于','>|大于','<|小于','≠|不等于']))); break;
    case 2: fields.push(selectField(1,t('Self switch','独立开关'),options(locale,['A','B','C','D'],['A','B','C','D'])),selectField(2,t('State','状态'),onOff(locale))); break;
    case 3: fields.push(numberField(1,t('Time','时间'),0,undefined,t('seconds','秒')),selectField(2,t('Comparison','比较方式'),options(locale,['≥|大于等于','≤|小于等于']))); break;
    case 4: {
      fields.push(refField(1,t('Actor','角色'),'actors'),selectField(2,t('Actor condition','角色条件'),options(locale,['In party|在队伍中','Name|名字','Class|职业','Skill|技能','Weapon|武器','Armor|防具','State|状态'])));
      const sources = ['', '', 'classes','skills','weapons','armors','states'];
      if (p[2] === 1) fields.push(textField(3,t('Name','名字')));
      else if (typeof p[2] === 'number' && sources[p[2]]) fields.push(refField(3,t('Required value','目标条件'),sources[p[2]]));
      break;
    }
    case 5: fields.push(refField(1,t('Enemy','敌人'),'troopMembers'),selectField(2,t('Condition','敌人条件'),options(locale,['Appeared|已出现','State|状态']))); if (p[2] === 1) fields.push(refField(3,t('State','状态'),'states')); break;
    case 6: fields.push(refField(1,t('Character','角色或事件'),'events',options(locale,['Player|玩家','This event|本事件'],[-1,0])),selectField(2,t('Direction','朝向'),directionOptions(locale,false))); break;
    case 7: fields.push(numberField(1,t('Gold','金钱'),0),selectField(2,t('Comparison','比较方式'),options(locale,['≥|大于等于','≤|小于等于','<|小于']))); break;
    case 8: fields.push(refField(1,t('Item','物品'),'items')); break;
    case 9: case 10: fields.push(refField(1,p[0] === 9 ? t('Weapon','武器') : t('Armor','防具'),p[0] === 9 ? 'weapons' : 'armors'),selectField(2,t('Include equipment','包含装备'),options(locale,['No|否','Yes|是'],[false,true]))); break;
    case 11: fields.push(selectField(1,t('Button','按键'),options(locale,['Down|下','Left|左','Right|右','Up|上','A','B','C','X','Y','Z','L','R'],[2,4,6,8,11,12,13,14,15,16,17,18]))); break;
    case 12: fields.push(textField(1,t('Condition script','条件脚本'),true)); break;
    case 13: fields.push(selectField(1,t('Vehicle','交通工具'),options(locale,['Boat|小船','Ship|大船','Airship|飞艇']))); break;
  }
  return { fields, change(parameters,index,value) {
    const next = [...parameters]; next[index] = value;
    if (index === 0 && typeof value === 'number') return [...(DEFAULTS[value] ?? next)];
    if (index === 2 && parameters[0] === 4) return typeof value === 'number' && value > 0 ? [4,parameters[1],value,value === 1 ? '' : 1] : [4,parameters[1],value];
    if (index === 2 && parameters[0] === 5) return value === 1 ? [5,parameters[1],1,1] : [5,parameters[1],0];
    if (index === 2 && parameters[0] === 1) next[3] = value === 1 ? 1 : 0;
    return next;
  } };
}
