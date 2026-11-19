import { type CommandFieldContext, type CommandFieldDefinition, type CommandField, options, text, selectField, refField, numberField, textField, onOff, operandOptions } from './types';

export function valueFields({ command, locale }: CommandFieldContext): CommandFieldDefinition | undefined {
  const p = command.parameters;
  const t = (en: string, zh: string) => text(locale,en,zh);
  const fields: CommandField[] = [];
  const addSubtract = options(locale,['Increase|增加','Decrease|减少']);
  const actor = (designation = 0, id = 1): void => {
    fields.push(selectField(designation,t('Target source','目标指定方式'),operandOptions(locale)));
    fields.push(refField(id,t('Actor','角色'),p[designation] === 1 ? 'variables' : 'actors',p[designation] === 0 ? options(locale,['Entire party|全队'],[0]) : undefined));
  };
  const amount = (operation: number, kind: number, value: number, minimum = 0): void => {
    fields.push(selectField(operation,t('Operation','操作'),addSubtract),selectField(kind,t('Amount source','数量来源'),operandOptions(locale)),p[kind] === 1 ? refField(value,t('Variable','数量变量'),'variables') : numberField(value,t('Amount','数量'),minimum));
  };
  switch (command.code) {
    case 103: fields.push(refField(0,t('Store in variable','保存到变量'),'variables'),numberField(1,t('Digits','位数'),1,8)); break;
    case 104: fields.push(refField(0,t('Store item ID in variable','物品ID保存到变量'),'variables')); break;
    case 117: fields.push(refField(0,t('Common event','公共事件'),'common_events')); break;
    case 118: fields.push(textField(0,t('Label name','标签名称'))); break;
    case 119: fields.push(refField(0,t('Jump to label','跳转标签'),'labels')); break;
    case 121: fields.push(refField(0,t('First switch','起始开关'),'switches'),refField(1,t('Last switch','结束开关'),'switches'),selectField(2,t('State','开关状态'),onOff(locale))); break;
    case 122: {
      fields.push(refField(0,t('First variable','起始变量'),'variables'),refField(1,t('Last variable','结束变量'),'variables'),selectField(2,t('Operation','操作'),options(locale,['Set =|赋值 =','Add +|加 +','Subtract −|减 −','Multiply ×|乘 ×','Divide ÷|除 ÷','Remainder %|余数 %'])),selectField(3,t('Operand source','操作数来源'),options(locale,['Constant|常量','Variable|变量','Random|随机数','Game data|游戏数据','Script|脚本'])));
      switch (p[3]) {
        case 0: fields.push(numberField(4,t('Value','数值'))); break;
        case 1: fields.push(refField(4,t('Variable','操作数变量'),'variables')); break;
        case 2: fields.push(numberField(4,t('Minimum','最小值')),numberField(5,t('Maximum','最大值'))); break;
        case 3: {
          fields.push(selectField(4,t('Game data','游戏数据'),options(locale,['Item count|物品数量','Weapon count|武器数量','Armor count|防具数量','Actor|角色','Enemy|敌人','Character|角色或事件','Party member|队伍成员','Other|其他'])));
          const sources=['items','weapons','armors','actors','troopMembers','events'];
          if (typeof p[4] === 'number' && p[4] < 6) fields.push(refField(5,t('Target','目标'),sources[p[4]],p[4] === 5 ? options(locale,['Player|玩家','This event|本事件'],[-1,0]) : undefined));
          else if (p[4] === 6) fields.push(numberField(5,t('Party slot','队伍位置'),0,3));
          else fields.push(selectField(5,t('Property','数据项'),options(locale,['Map ID|地图ID','Party size|队伍人数','Gold|金钱','Steps|步数','Play time|游戏时间','Timer|计时器','Save count|存档次数','Battle count|战斗次数'])));
          if (p[4] === 3) fields.push(selectField(6,t('Actor property','角色数据项'),options(locale,['Level|等级','EXP|经验值','HP','MP','Maximum HP|最大HP','Maximum MP|最大MP','Attack|攻击','Defense|防御','Magic attack|魔法攻击','Magic defense|魔法防御','Agility|敏捷','Luck|幸运'])));
          if (p[4] === 4) fields.push(selectField(6,t('Enemy property','敌人数据项'),options(locale,['HP','MP','Maximum HP|最大HP','Maximum MP|最大MP','Attack|攻击','Defense|防御','Magic attack|魔法攻击','Magic defense|魔法防御','Agility|敏捷','Luck|幸运'])));
          if (p[4] === 5) fields.push(selectField(6,t('Character property','角色或事件数据项'),options(locale,['Map X|地图横坐标','Map Y|地图纵坐标','Direction|朝向','Screen X|屏幕横坐标','Screen Y|屏幕纵坐标'])));
          break;
        }
        case 4: fields.push(textField(4,t('Expression','脚本表达式'),true)); break;
      }
      break;
    }
    case 123: fields.push(selectField(0,t('Self switch','独立开关'),options(locale,['A','B','C','D'],['A','B','C','D'])),selectField(1,t('State','状态'),onOff(locale))); break;
    case 124: fields.push(selectField(0,t('Timer','计时器操作'),options(locale,['Start|开始','Stop|停止']))); if (p[0] === 0) fields.push(numberField(1,t('Time','时间'),0,undefined,t('seconds','秒'))); break;
    case 125: amount(0,1,2); break;
    case 126: case 127: case 128: fields.push(refField(0,t('Item','物品'),command.code === 126 ? 'items' : command.code === 127 ? 'weapons' : 'armors')); amount(1,2,3); if (command.code !== 126) fields.push(selectField(4,t('Include equipment','包含装备'),options(locale,['No|否','Yes|是'],[false,true]))); break;
    case 129: fields.push(refField(0,t('Actor','角色'),'actors'),selectField(1,t('Operation','操作'),options(locale,['Add to party|加入队伍','Remove from party|离开队伍']))); if (p[1] === 0) fields.push(selectField(2,t('Initialize actor','初始化角色'),options(locale,['No|否','Yes|是'],[false,true]))); break;
    case 134: case 135: case 136: case 137: fields.push(selectField(0,t('Access','许可'),options(locale,['Disable|禁止','Enable|允许']))); break;
    case 211: fields.push(selectField(0,t('Transparency','透明'),options(locale,['Transparent|透明','Visible|显示']))); break;
    case 216: fields.push(selectField(0,t('Followers','跟随角色'),options(locale,['Show|显示','Hide|隐藏']))); break;
    case 281: fields.push(selectField(0,t('Map name','地图名称'),options(locale,['Show|显示','Hide|隐藏']))); break;
    case 303: fields.push(refField(0,t('Actor','角色'),'actors'),numberField(1,t('Maximum characters','名字最大字数'),1,16)); break;
    case 311: case 312: case 315: case 316: actor(); amount(2,3,4); if (command.code === 311) fields.push(selectField(5,t('Allow knockout','允许战斗不能'),options(locale,['No|否','Yes|是'],[false,true]))); if (command.code === 315 || command.code === 316) fields.push(selectField(5,t('Show level up','显示升级'),options(locale,['No|否','Yes|是'],[false,true]))); break;
    case 313: actor(); fields.push(selectField(2,t('Operation','操作'),options(locale,['Add state|添加状态','Remove state|解除状态'])),refField(3,t('State','状态'),'states')); break;
    case 314: actor(); break;
    case 317: actor(); fields.push(selectField(2,t('Attribute','能力'),options(locale,['Maximum HP|最大HP','Maximum MP|最大MP','Attack|攻击','Defense|防御','Magic attack|魔法攻击','Magic defense|魔法防御','Agility|敏捷','Luck|幸运']))); amount(3,4,5); break;
    case 318: actor(); fields.push(selectField(2,t('Operation','操作'),options(locale,['Learn|习得','Forget|遗忘'])),refField(3,t('Skill','技能'),'skills')); break;
    case 319: fields.push(refField(0,t('Actor','角色'),'actors'),selectField(1,t('Equipment slot','装备部位'),options(locale,['Weapon|武器','Shield|盾牌','Head|头部','Body|身体','Accessory|饰品'])),refField(2,t('Equipment','装备'),p[1] === 0 ? 'weapons' : 'armors',options(locale,['None|卸下'],[0]))); break;
    case 320: case 324: fields.push(refField(0,t('Actor','角色'),'actors'),textField(1,command.code === 320 ? t('Name','名字') : t('Nickname','昵称'))); break;
    case 321: fields.push(refField(0,t('Actor','角色'),'actors'),refField(1,t('Class','职业'),'classes')); break;
    case 331: case 332: fields.push(refField(0,t('Enemy','敌人'),'troopMembers',options(locale,['All enemies|全体敌人'],[-1]))); amount(1,2,3); if (command.code === 331) fields.push(selectField(4,t('Allow knockout','允许战斗不能'),options(locale,['No|否','Yes|是'],[false,true]))); break;
    case 333: fields.push(refField(0,t('Enemy','敌人'),'troopMembers',options(locale,['All enemies|全体敌人'],[-1])),selectField(1,t('Operation','操作'),options(locale,['Add state|添加状态','Remove state|解除状态'])),refField(2,t('State','状态'),'states')); break;
    case 334: case 335: fields.push(refField(0,t('Enemy','敌人'),'troopMembers',command.code === 334 ? options(locale,['All enemies|全体敌人'],[-1]) : undefined)); break;
    case 336: case 337: fields.push(refField(0,t('Enemy','敌人'),'troopMembers'),refField(1,command.code === 336 ? t('Transform into','变身敌人') : t('Animation','动画'),command.code === 336 ? 'enemies' : 'animations')); break;
    case 339: fields.push(selectField(0,t('Battler','战斗者类型'),options(locale,['Enemy|敌人','Actor|角色'])),refField(1,t('Battler','战斗者'),p[0] === 0 ? 'troopMembers' : 'actors'),refField(2,t('Skill','技能'),'skills'),selectField(3,t('Target','目标'),options(locale,['Last target|上次目标','Random|随机','Slot 1|位置1','Slot 2|位置2','Slot 3|位置3','Slot 4|位置4','Slot 5|位置5','Slot 6|位置6','Slot 7|位置7','Slot 8|位置8'],[-2,-1,0,1,2,3,4,5,6,7]))); break;
    default: return undefined;
  }
  return { fields, change(parameters,index,value) {
    const next = [...parameters]; next[index] = value;
    if (command.code === 122 && index === 3) return [...next.slice(0,4),...(value === 2 ? [0,100] : value === 3 ? [0,1,0] : value === 4 ? [''] : [value === 1 ? 1 : 0])];
    if (command.code === 122 && index === 4 && parameters[3] === 3) return [...next.slice(0,5),value === 7 ? 0 : 1,...(typeof value === 'number' && value >= 3 && value <= 5 ? [0] : [])];
    if (command.code === 124 && index === 0 && value === 0 && next[1] === undefined) next[1] = 60;
    return next;
  } };
}
