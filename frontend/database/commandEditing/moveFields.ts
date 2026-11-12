import { type CommandFieldDefinition, type CommandFieldContext, selectField, numberField, refField, textField, options, text } from './types';

export const MOVE_NAMES = ['End|结束', 'Move down|向下移动', 'Move left|向左移动', 'Move right|向右移动', 'Move up|向上移动', 'Move lower left|左下移动', 'Move lower right|右下移动', 'Move upper left|左上移动', 'Move upper right|右上移动', 'Move random|随机移动', 'Move toward player|接近玩家', 'Move away from player|远离玩家', 'Move forward|前进一步', 'Move backward|后退一步', 'Jump|跳跃', 'Wait|等待', 'Turn down|朝下', 'Turn left|朝左', 'Turn right|朝右', 'Turn up|朝上', 'Turn 90 right|右转90度', 'Turn 90 left|左转90度', 'Turn 180|转180度', 'Turn 90 random|随机转90度', 'Turn random|随机朝向', 'Turn toward player|面向玩家', 'Turn away from player|背向玩家', 'Switch ON|开关打开', 'Switch OFF|开关关闭', 'Move speed|移动速度', 'Move frequency|移动频率', 'Walking animation ON|步行动画开启', 'Walking animation OFF|步行动画关闭', 'Stepping animation ON|踏步动画开启', 'Stepping animation OFF|踏步动画关闭', 'Direction fix ON|固定朝向开启', 'Direction fix OFF|固定朝向关闭', 'Through ON|穿透开启', 'Through OFF|穿透关闭', 'Transparent ON|透明开启', 'Transparent OFF|透明关闭', 'Change graphic|更改行走图', 'Opacity|不透明度', 'Blend mode|混合方式', 'Play SE|播放音效', 'Script|脚本'] as const;

export function moveFields(context: CommandFieldContext): CommandFieldDefinition {
  const { command, locale } = context;
  const label = (en: string, zh: string): string => text(locale, en, zh);
  switch (command.code) {
    case 14: return { fields: [numberField(0, label('X offset', '横向位移')), numberField(1, label('Y offset', '纵向位移'))] };
    case 15: return { fields: [numberField(0, label('Duration', '等待时间'), 1, undefined, label('frames', '帧'))] };
    case 27: case 28: return { fields: [refField(0, label('Switch', '开关'), 'switches')] };
    case 29: return { fields: [selectField(0, label('Move speed', '移动速度'), options(locale, ['1/8|1/8倍', '1/4|1/4倍', '1/2|1/2倍', 'Normal|正常', '2x|2倍', '4x|4倍'], [1, 2, 3, 4, 5, 6]))] };
    case 30: return { fields: [selectField(0, label('Frequency', '移动频率'), options(locale, ['Lowest|最低', 'Low|低', 'Normal|正常', 'High|高', 'Highest|最高'], [1, 2, 3, 4, 5]))] };
    case 41: return { fields: [{ kind: 'resource', index: 0, label: label('Character', '行走图'), directory: 'Graphics/Characters', preview: 'character', indexParameter: 1 }, numberField(1, label('Character index', '行走图序号'), 0, 7)] };
    case 42: return { fields: [numberField(0, label('Opacity', '不透明度'), 0, 255)] };
    case 43: return { fields: [selectField(0, label('Blend mode', '混合方式'), options(locale, ['Normal|普通', 'Add|加法', 'Subtract|减法']))] };
    case 44: return { fields: [{ kind: 'audio', index: 0, label: label('Sound effect', '音效'), directory: 'Audio/SE' }] };
    case 45: return { fields: [textField(0, label('Script', '脚本内容'), true)] };
    default: return { fields: [] };
  }
}

export function compoundFields(context: CommandFieldContext): CommandFieldDefinition | undefined {
  const { command, locale } = context;
  switch (command.code) {
    case 102: return { fields: [selectField(1, text(locale, 'Cancel action', '取消操作'), options(locale, ['Disallow cancel|禁止取消', 'Choice 1|选择第一项', 'Choice 2|选择第二项', 'Choice 3|选择第三项', 'Choice 4|选择第四项', 'Cancel branch|取消分支']))] };
    case 205: return { fields: [refField(0, text(locale, 'Target', '移动目标'), 'events', options(locale, ['Player|玩家', 'This event|本事件'], [-1, 0]))] };
    case 302: return { fields: [selectField(4, text(locale, 'Purchase only', '仅可购买'), options(locale, ['Allow buying and selling|允许买卖', 'Purchase only|仅可购买'], [false, true]))] };
    case 355: case 655: return { fields: [textField(0, text(locale, 'Script', '脚本内容'), true)] };
    case 108: case 408: return { fields: [textField(0, text(locale, 'Comment', '注释内容'), true)] };
    case 401: case 405: return { fields: [textField(0, text(locale, 'Message', '对白内容'), true)] };
    default: return undefined;
  }
}
