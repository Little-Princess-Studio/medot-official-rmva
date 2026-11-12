/**
 * Pure, read-only projection of a flat RGSS3 command list into dense,
 * RMVA-style display rows for the legacy event list view.
 *
 * `eventConvert.ts` is the authority for the graph ⇄ command-list boundary:
 * `flowToCommandList` produces the exact flat list the export boundary would
 * write, in execution order, with the real indentation and with structural
 * nodes (If / Choices / Loop / Battle) expanded back into their sibling rows.
 * This module only turns that list into human-readable rows. It never mutates
 * the list, the graph, or the retained origin bytes.
 *
 * No Vue, no store, no I/O.
 */

import type { RmvaEventCommand } from '../eventCommands';
import { eventCommandLabel } from './eventCommandLabels';

export type EventCommandLocale = 'en' | 'zh-CN';

/** Visual role of a row: a normal command, a branch row, or a data row. */
export type EventCommandRowKind = 'command' | 'branch' | 'continuation';

export interface EventCommandDisplayRow {
  /** Stable list key (`index:code`); the list is read-only. */
  readonly key: string;
  readonly code: number;
  readonly indent: number;
  readonly kind: EventCommandRowKind;
  readonly label: string;
  readonly detail: string;
  /** Extra lines rendered as a code block (multi-line 355 Script only). */
  readonly lines: readonly string[];
}

interface BilingualLabel {
  readonly en: string;
  readonly zh: string;
}

/** Chinese labels for the RGSS3 interpreter catalog (mirrors eventCommandLabels.ts). */
const EVENT_COMMAND_LABEL_ZH: Readonly<Record<number, string>> = {
  0: '结束',
  101: '显示文字',
  102: '显示选项',
  103: '输入数值',
  104: '选择物品',
  105: '显示滚动文字',
  108: '注释',
  111: '条件分支',
  112: '循环',
  113: '中断循环',
  115: '结束事件处理',
  117: '调用公共事件',
  118: '标签',
  119: '跳转标签',
  121: '开关操作',
  122: '变量操作',
  123: '独立开关操作',
  124: '计时器操作',
  125: '增减金钱',
  126: '增减物品',
  127: '增减武器',
  128: '增减防具',
  129: '增减队伍成员',
  132: '更改战斗BGM',
  133: '更改胜利ME',
  134: '更改存档许可',
  135: '更改菜单许可',
  136: '更改遇敌',
  137: '更改编队许可',
  138: '更改窗口颜色',
  201: '场所移动',
  202: '设置交通工具位置',
  203: '设置事件位置',
  204: '滚动地图',
  205: '设置移动路线',
  206: '上下交通工具',
  211: '更改透明度',
  212: '显示动画',
  213: '显示气球图标',
  214: '暂时消除事件',
  216: '更改玩家跟随者',
  217: '集合跟随者',
  221: '淡出画面',
  222: '淡入画面',
  223: '画面色调',
  224: '画面闪烁',
  225: '画面震动',
  230: '等待',
  231: '显示图片',
  232: '移动图片',
  233: '旋转图片',
  234: '图片色调',
  235: '消除图片',
  236: '设置天气',
  241: '播放BGM',
  242: 'BGM淡出',
  243: '保存BGM',
  244: '恢复BGM',
  245: '播放BGS',
  246: 'BGS淡出',
  249: '播放ME',
  250: '播放SE',
  251: '停止SE',
  261: '播放影片',
  281: '更改地图名称显示',
  282: '更改图块组',
  283: '更改战斗背景',
  284: '更改远景',
  285: '获取位置信息',
  301: '战斗处理',
  302: '商店处理',
  303: '名称输入处理',
  311: '增减HP',
  312: '增减MP',
  313: '增减状态',
  314: '完全恢复',
  315: '增减EXP',
  316: '增减等级',
  317: '增减能力值',
  318: '增减技能',
  319: '更改装备',
  320: '更改名字',
  321: '更改职业',
  322: '更改角色图像',
  323: '更改交通工具图像',
  324: '更改昵称',
  331: '增减敌人HP',
  332: '增减敌人MP',
  333: '增减敌人状态',
  334: '敌人完全恢复',
  335: '敌人出现',
  336: '敌人变身',
  337: '显示战斗动画',
  339: '强制行动',
  340: '中止战斗',
  351: '打开菜单画面',
  352: '打开存档画面',
  353: '游戏结束',
  354: '返回标题画面',
  355: '脚本',
  401: '文字数据',
  402: '当[**]',
  403: '当取消',
  404: '分支结束',
  405: '滚动文字数据',
  408: '注释数据',
  411: '除此之外',
  412: '分支结束',
  413: '重复以上',
  601: '胜利时',
  602: '逃跑时',
  603: '失败时',
  604: '战斗结束',
  605: '商店物品',
  655: '脚本数据'
};

/** Resolve a command code to its display label in the active locale. */
export function eventCommandDisplayLabel(code: number, locale: EventCommandLocale): string {
  if (locale === 'zh-CN') return EVENT_COMMAND_LABEL_ZH[code] ?? `指令 #${code}`;
  return eventCommandLabel(code);
}

// --- Lookup tables ---------------------------------------------------------

const DIRECTION_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'retain', zh: '保持' },
  2: { en: 'down', zh: '下' },
  4: { en: 'left', zh: '左' },
  6: { en: 'right', zh: '右' },
  8: { en: 'up', zh: '上' }
};

const BACKGROUND_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'normal', zh: '普通' },
  1: { en: 'dim', zh: '暗淡' },
  2: { en: 'transparent', zh: '透明' }
};

const POSITION_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'top', zh: '上' },
  1: { en: 'middle', zh: '中' },
  2: { en: 'bottom', zh: '下' }
};

const CANCEL_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'disallow', zh: '禁止' },
  1: { en: 'allow', zh: '允许' },
  2: { en: 'branch', zh: '分支' }
};

const FADE_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'black', zh: '黑色' },
  1: { en: 'white', zh: '白色' },
  2: { en: 'none', zh: '无' }
};

const VEHICLE_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'Boat', zh: '小船' },
  1: { en: 'Ship', zh: '大船' },
  2: { en: 'Airship', zh: '飞艇' }
};

const BLEND_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'normal', zh: '普通' },
  1: { en: 'add', zh: '加法' },
  2: { en: 'sub', zh: '减法' }
};

const ORIGIN_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'upper-left', zh: '左上' },
  1: { en: 'center', zh: '中心' }
};

const ITEM_KIND_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'Item', zh: '物品' },
  1: { en: 'Weapon', zh: '武器' },
  2: { en: 'Armor', zh: '防具' }
};

const PRICE_TYPE_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'normal price', zh: '普通价格' },
  1: { en: 'specified price', zh: '指定价格' }
};

const PARAM_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'MHP', zh: '最大HP' },
  1: { en: 'MMP', zh: '最大MP' },
  2: { en: 'ATK', zh: '攻击' },
  3: { en: 'DEF', zh: '防御' },
  4: { en: 'MAT', zh: '魔法' },
  5: { en: 'MDF', zh: '魔防' },
  6: { en: 'AGI', zh: '敏捷' },
  7: { en: 'LUK', zh: '幸运' }
};

const SLOT_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'Weapon', zh: '武器' },
  1: { en: 'Shield', zh: '盾牌' },
  2: { en: 'Head', zh: '头部' },
  3: { en: 'Body', zh: '身体' },
  4: { en: 'Accessory', zh: '饰品' }
};

const INFO_TYPE_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'Map name', zh: '地图名称' },
  1: { en: 'Map ID', zh: '地图ID' },
  2: { en: 'Event ID', zh: '事件ID' },
  3: { en: 'Tile ID', zh: '图块ID' },
  4: { en: 'Event X', zh: '事件X' },
  5: { en: 'Event Y', zh: '事件Y' }
};

const BATTLER_TYPE_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'Enemy', zh: '敌人' },
  1: { en: 'Actor', zh: '角色' }
};

const PRIORITY_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'normal', zh: '普通' },
  1: { en: 'immediate', zh: '立即' }
};

const BUTTON_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'A', zh: 'A' },
  1: { en: 'B', zh: 'B' },
  2: { en: 'C', zh: 'C' },
  3: { en: 'X', zh: 'X' },
  4: { en: 'Y', zh: 'Y' },
  5: { en: 'Z', zh: 'Z' },
  6: { en: 'L', zh: 'L' },
  7: { en: 'R', zh: 'R' }
};

const MOVE_COMMAND_LABELS: Readonly<Record<number, BilingualLabel>> = {
  0: { en: 'End', zh: '结束' },
  1: { en: 'Move Down', zh: '向下移动' },
  2: { en: 'Move Left', zh: '向左移动' },
  3: { en: 'Move Right', zh: '向右移动' },
  4: { en: 'Move Up', zh: '向上移动' },
  5: { en: 'Move Lower Left', zh: '向左下移动' },
  6: { en: 'Move Lower Right', zh: '向右下移动' },
  7: { en: 'Move Upper Left', zh: '向左上移动' },
  8: { en: 'Move Upper Right', zh: '向右上移动' },
  9: { en: 'Move Random', zh: '随机移动' },
  10: { en: 'Move toward Player', zh: '接近玩家' },
  11: { en: 'Move away from Player', zh: '远离玩家' },
  12: { en: 'Move Forward', zh: '向前移动' },
  13: { en: 'Move Backward', zh: '向后移动' },
  14: { en: 'Jump', zh: '跳跃' },
  15: { en: 'Wait', zh: '等待' },
  16: { en: 'Turn Down', zh: '朝下' },
  17: { en: 'Turn Left', zh: '朝左' },
  18: { en: 'Turn Right', zh: '朝右' },
  19: { en: 'Turn Up', zh: '朝上' },
  20: { en: 'Turn 90° Right', zh: '右转90°' },
  21: { en: 'Turn 90° Left', zh: '左转90°' },
  22: { en: 'Turn 180°', zh: '转身180°' },
  23: { en: 'Turn 90° Random', zh: '随机转90°' },
  24: { en: 'Turn Random', zh: '随机转向' },
  25: { en: 'Switch ON', zh: '开关ON' },
  26: { en: 'Switch OFF', zh: '开关OFF' },
  27: { en: 'Change Speed', zh: '更改速度' },
  28: { en: 'Change Frequency', zh: '更改频率' },
  29: { en: 'Change Opacity', zh: '更改不透明度' },
  30: { en: 'Change Blend Mode', zh: '更改混合模式' },
  31: { en: 'Play SE', zh: '播放SE' },
  32: { en: 'Script', zh: '脚本' }
};

const COMPARISON_LABELS: readonly string[] = ['==', '>=', '<=', '>', '<', '!='];
const GOLD_COMPARISON_LABELS: readonly string[] = ['>=', '<=', '<', '>'];
const TIMER_COMPARISON_LABELS: readonly string[] = ['>=', '<='];
const VARIABLE_OPERATION_LABELS: readonly string[] = ['=', '+=', '-=', '*=', '/=', '%='];

const BRANCH_CODES: ReadonlySet<number> = new Set([
  102, 111, 112, 301, 402, 403, 404, 411, 412, 413, 601, 602, 603, 604
]);

const CONTINUATION_CODES: ReadonlySet<number> = new Set([401, 405, 408, 505, 605, 655]);

/** Commands whose payload is empty; they must not render a stray `[]`. */
const NO_DETAIL_CODES: ReadonlySet<number> = new Set([
  0, 112, 113, 115, 206, 214, 217, 221, 222, 243, 244, 251, 340, 351, 352, 353, 354,
  601, 602, 603, 604
]);

// --- Primitive helpers -----------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pick(locale: EventCommandLocale, en: string, zh: string): string {
  return locale === 'zh-CN' ? zh : en;
}

function label(
  table: Readonly<Record<number, BilingualLabel>>,
  code: number,
  locale: EventCommandLocale,
  fallback: string
): string {
  const entry = table[code];
  if (entry === undefined) return fallback;
  return locale === 'zh-CN' ? entry.zh : entry.en;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function param(command: RmvaEventCommand, index: number): unknown {
  return command.parameters[index];
}

/** Keep a value on one display line without adding JSON quotes. */
function formatLine(text: string): string {
  return text.replace(/\r?\n/g, ' ⏎ ');
}

/**
 * Compact, quote-free rendering of any parameter value. Strings stay raw,
 * arrays stay bracketed, and Ruby object graphs become `Class(k: v, ...)`.
 */
function formatValue(value: unknown, locale: EventCommandLocale, depth = 0): string {
  if (depth > 4) return '…';
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    return value.length === 0 ? pick(locale, '(empty)', '（空）') : formatLine(value);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '?';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) {
    return `[${value.map((entry) => formatValue(entry, locale, depth + 1)).join(', ')}]`;
  }
  if (isRecord(value)) return formatRecord(value, locale, depth + 1);
  return String(value);
}

function formatRecord(
  value: Record<string, unknown>,
  locale: EventCommandLocale,
  depth: number
): string {
  if (typeof value.__symbol === 'string') return value.__symbol;

  const className = typeof value.__class === 'string' ? value.__class : '';
  const ivars = isRecord(value.ivars) ? value.ivars : null;

  if (className === 'Array' && Array.isArray(value.items)) {
    return `[${value.items.map((entry) => formatValue(entry, locale, depth + 1)).join(', ')}]`;
  }

  if (className === 'RPG::AudioFile' && ivars !== null) {
    const name = asString(ivars['@name']);
    const volume = asNumber(ivars['@volume'], 100);
    const pitch = asNumber(ivars['@pitch'], 100);
    return `${name.length > 0 ? name : pick(locale, '(none)', '（无）')} · vol ${volume} · pitch ${pitch}`;
  }

  if ((className === 'RPG::Tone' || className === 'Tone') && ivars !== null) {
    return `Tone(${asNumber(ivars['@red'], 0)}, ${asNumber(ivars['@green'], 0)}, ${asNumber(ivars['@blue'], 0)}, ${asNumber(ivars['@gray'], 0)})`;
  }

  if ((className === 'RPG::Color' || className === 'Color') && ivars !== null) {
    return `Color(${asNumber(ivars['@red'], 0)}, ${asNumber(ivars['@green'], 0)}, ${asNumber(ivars['@blue'], 0)}, ${asNumber(ivars['@alpha'], 0)})`;
  }

  if (className === 'RPG::MoveRoute' && ivars !== null) {
    const rawList = ivars['@list'];
    const list = Array.isArray(rawList)
      ? rawList
      : isRecord(rawList) && Array.isArray(rawList.items)
        ? rawList.items
        : [];
    const flags: string[] = [];
    if (ivars['@repeat'] === true) flags.push(pick(locale, 'repeat', '重复'));
    if (ivars['@skippable'] === true) flags.push(pick(locale, 'skippable', '可跳过'));
    if (ivars['@wait'] === true) flags.push(pick(locale, 'wait', '等待'));
    return `MoveRoute(${list.length} ${pick(locale, 'steps', '步')}${flags.length > 0 ? `, ${flags.join(', ')}` : ''})`;
  }

  if (className === 'RPG::MoveCommand' && ivars !== null) {
    const code = asNumber(ivars['@code'], 0);
    const parameters = ivars['@parameters'];
    const moveLabel = label(MOVE_COMMAND_LABELS, code, locale, `${pick(locale, 'Move', '移动')} #${code}`);
    return parameters === undefined ? moveLabel : `${moveLabel} ${formatValue(parameters, locale, depth + 1)}`;
  }

  const entries = Object.entries(ivars ?? value).filter(
    ([key]) => key !== '__class' && key !== '__id' && key !== 'ivars'
  );
  const body = entries
    .map(([key, entry]) => `${key.replace(/^@/, '')}: ${formatValue(entry, locale, depth + 1)}`)
    .join(', ');
  if (className.length > 0) return `${className.replace(/^RPG::/, '')}(${body})`;
  return `{${body}}`;
}

// --- Small semantic formatters ---------------------------------------------

function formatState(value: number, locale: EventCommandLocale): string {
  return value === 0 ? pick(locale, 'ON', '开') : pick(locale, 'OFF', '关');
}

function formatComparison(value: number): string {
  return COMPARISON_LABELS[value] ?? `op ${value}`;
}

function formatGoldComparison(value: number): string {
  return GOLD_COMPARISON_LABELS[value] ?? `op ${value}`;
}

function formatTimerComparison(value: number): string {
  return TIMER_COMPARISON_LABELS[value] ?? `op ${value}`;
}

function formatDirection(value: number, locale: EventCommandLocale): string {
  return label(DIRECTION_LABELS, value, locale, `#${value}`);
}

function formatFade(value: number, locale: EventCommandLocale): string {
  return label(FADE_LABELS, value, locale, `#${value}`);
}

function formatVehicle(value: number, locale: EventCommandLocale): string {
  return label(VEHICLE_LABELS, value, locale, `#${value}`);
}

function formatTarget(value: number, locale: EventCommandLocale): string {
  if (value === -1) return pick(locale, 'Player', '玩家');
  if (value === 0) return pick(locale, 'This event', '本事件');
  return `${pick(locale, 'Event', '事件')} #${value}`;
}

function formatActorTarget(designation: number, id: number, locale: EventCommandLocale): string {
  return designation === 0
    ? `${pick(locale, 'Actor', '角色')} #${id}`
    : `${pick(locale, 'Variable', '变量')} #${id} (${pick(locale, 'actor', '角色')})`;
}

function formatEnemyTarget(index: number, locale: EventCommandLocale): string {
  return index === -1
    ? pick(locale, 'All enemies', '所有敌人')
    : `${pick(locale, 'Enemy', '敌人')} #${index}`;
}

function formatOperand(operandType: number, operand: number, locale: EventCommandLocale): string {
  return operandType === 0
    ? String(operand)
    : `${pick(locale, 'Variable', '变量')} #${operand}`;
}

function formatOperation(value: number, locale: EventCommandLocale): string {
  return value === 0 ? pick(locale, 'increase', '增加') : pick(locale, 'decrease', '减少');
}

function formatActorOperation(value: number, locale: EventCommandLocale): string {
  return value === 0 ? pick(locale, 'add', '增加') : pick(locale, 'remove', '减少');
}

function formatPartyOperation(value: number, locale: EventCommandLocale): string {
  return value === 0 ? pick(locale, 'add', '加入') : pick(locale, 'remove', '移除');
}

function formatTimerOperation(value: number, locale: EventCommandLocale): string {
  return value === 0 ? pick(locale, 'start', '开始') : pick(locale, 'stop', '停止');
}

function formatFlag(
  value: number,
  locale: EventCommandLocale,
  onEn: string,
  onZh: string,
  offEn: string,
  offZh: string
): string {
  return value === 0 ? pick(locale, onEn, onZh) : pick(locale, offEn, offZh);
}

function formatItemKind(value: number, locale: EventCommandLocale): string {
  return label(ITEM_KIND_LABELS, value, locale, `#${value}`);
}

function formatPrice(priceType: number, price: number, locale: EventCommandLocale): string {
  return priceType === 0
    ? label(PRICE_TYPE_LABELS, 0, locale, pick(locale, 'normal price', '普通价格'))
    : `${label(PRICE_TYPE_LABELS, 1, locale, pick(locale, 'specified price', '指定价格'))} ${price}`;
}

function formatShopGood(
  goodsType: number,
  itemId: number,
  priceType: number,
  price: number,
  locale: EventCommandLocale
): string {
  return `${formatItemKind(goodsType, locale)} #${itemId} · ${formatPrice(priceType, price, locale)}`;
}

function formatInfoType(value: number, locale: EventCommandLocale): string {
  return label(INFO_TYPE_LABELS, value, locale, `#${value}`);
}

function formatParamId(value: number, locale: EventCommandLocale): string {
  return label(PARAM_LABELS, value, locale, `#${value}`);
}

function formatSlot(value: number, locale: EventCommandLocale): string {
  return label(SLOT_LABELS, value, locale, `#${value}`);
}

function formatBattlerType(value: number, locale: EventCommandLocale): string {
  return label(BATTLER_TYPE_LABELS, value, locale, `#${value}`);
}

function formatPriority(value: number, locale: EventCommandLocale): string {
  return label(PRIORITY_LABELS, value, locale, `#${value}`);
}

function formatSwitchRange(start: number, end: number, locale: EventCommandLocale): string {
  return start === end
    ? `${pick(locale, 'Switch', '开关')} #${start}`
    : `${pick(locale, 'Switches', '开关')} #${start}..${end}`;
}

function formatVariableRange(start: number, end: number, locale: EventCommandLocale): string {
  return start === end
    ? `${pick(locale, 'Variable', '变量')} #${start}`
    : `${pick(locale, 'Variables', '变量')} #${start}..${end}`;
}

function formatVariableOperation(operation: number): string {
  return VARIABLE_OPERATION_LABELS[operation] ?? `op ${operation}`;
}

function formatVariableOperand(command: RmvaEventCommand, locale: EventCommandLocale): string {
  const kind = asNumber(param(command, 3), 0);
  switch (kind) {
    case 0:
      return String(asNumber(param(command, 4), 0));
    case 1:
      return `${pick(locale, 'Variable', '变量')} #${asNumber(param(command, 4), 0)}`;
    case 2:
      return `${pick(locale, 'Random', '随机')} ${asNumber(param(command, 4), 0)}..${asNumber(param(command, 5), 0)}`;
    case 3:
      return `${pick(locale, 'Game data', '游戏数据')} ${formatValue(command.parameters.slice(4), locale)}`;
    case 4:
      return `${pick(locale, 'Script', '脚本')}: ${formatValue(param(command, 4), locale)}`;
    default:
      return formatValue(command.parameters.slice(4), locale);
  }
}

function formatExtraParams(
  command: RmvaEventCommand,
  start: number,
  locale: EventCommandLocale
): string {
  const extra = command.parameters.slice(start);
  return extra.length > 0 ? ` (${formatValue(extra, locale)})` : '';
}

function formatCondition(command: RmvaEventCommand, locale: EventCommandLocale): string {
  const type = asNumber(param(command, 0), -1);
  switch (type) {
    case 0: {
      const id = asNumber(param(command, 1), 1);
      const on = asNumber(param(command, 2), 0) === 0;
      return `${pick(locale, 'Switch', '开关')} #${id} ${on ? pick(locale, 'is ON', '为开') : pick(locale, 'is OFF', '为关')}`;
    }
    case 1: {
      const id = asNumber(param(command, 1), 1);
      const operandType = asNumber(param(command, 2), 0);
      const operand = asNumber(param(command, 3), 0);
      const comparison = formatComparison(asNumber(param(command, 4), 0));
      const rhs = operandType === 0
        ? String(operand)
        : `${pick(locale, 'Variable', '变量')} #${operand}`;
      return `${pick(locale, 'Variable', '变量')} #${id} ${comparison} ${rhs}`;
    }
    case 2: {
      const ch = asString(param(command, 1)) || 'A';
      const on = asNumber(param(command, 2), 0) === 0;
      return `${pick(locale, 'Self switch', '独立开关')} ${ch} ${on ? pick(locale, 'is ON', '为开') : pick(locale, 'is OFF', '为关')}`;
    }
    case 3: {
      const comparison = formatTimerComparison(asNumber(param(command, 1), 0));
      const seconds = asNumber(param(command, 2), 0);
      return `${pick(locale, 'Timer', '计时器')} ${comparison} ${seconds}s`;
    }
    case 4:
      return `${pick(locale, 'Actor', '角色')} #${asNumber(param(command, 1), 1)} · ${pick(locale, 'condition', '条件')} ${asNumber(param(command, 2), 0)}${formatExtraParams(command, 3, locale)}`;
    case 5:
      return `${pick(locale, 'Enemy', '敌人')} #${asNumber(param(command, 1), 0)} · ${pick(locale, 'condition', '条件')} ${asNumber(param(command, 2), 0)}${formatExtraParams(command, 3, locale)}`;
    case 6:
      return `${pick(locale, 'Event', '事件')} #${asNumber(param(command, 1), 0)} · ${pick(locale, 'condition', '条件')} ${asNumber(param(command, 2), 0)}${formatExtraParams(command, 3, locale)}`;
    case 7: {
      const comparison = formatGoldComparison(asNumber(param(command, 1), 0));
      const value = asNumber(param(command, 2), 0);
      return `${pick(locale, 'Gold', '金钱')} ${comparison} ${value}`;
    }
    case 8:
      return `${pick(locale, 'Item', '物品')} #${asNumber(param(command, 1), 1)} ${pick(locale, 'possessed', '持有')}`;
    case 9:
      return `${pick(locale, 'Weapon', '武器')} #${asNumber(param(command, 1), 1)} ${pick(locale, 'possessed', '持有')}`;
    case 10:
      return `${pick(locale, 'Armor', '防具')} #${asNumber(param(command, 1), 1)} ${pick(locale, 'possessed', '持有')}`;
    case 11: {
      const button = asNumber(param(command, 1), 0);
      return `${pick(locale, 'Button', '按键')} ${label(BUTTON_LABELS, button, locale, `#${button}`)} ${pick(locale, 'pressed', '按下')}`;
    }
    case 12:
      return `${pick(locale, 'Script', '脚本')}: ${formatValue(param(command, 1), locale)}`;
    case 13: {
      const vehicle = asNumber(param(command, 1), 0);
      return `${pick(locale, 'Vehicle', '交通工具')} ${formatVehicle(vehicle, locale)} ${pick(locale, 'ridden', '乘坐中')}`;
    }
    default:
      return `${pick(locale, 'Condition', '条件')} ${formatValue(command.parameters.slice(1), locale)}`;
  }
}

function formatChoices(command: RmvaEventCommand, locale: EventCommandLocale): string {
  const raw = param(command, 0);
  const choices = Array.isArray(raw)
    ? raw.map((entry) => (typeof entry === 'string' ? entry : String(entry)))
    : [];
  const cancel = asNumber(param(command, 1), 0);
  const list = choices.length > 0
    ? choices.join(' / ')
    : pick(locale, '(no choices)', '（无选项）');
  return `${pick(locale, 'Choices', '选项')}: ${list} · ${pick(locale, 'Cancel', '取消')}: ${label(CANCEL_LABELS, cancel, locale, String(cancel))}`;
}

function formatShowPicture(command: RmvaEventCommand, locale: EventCommandLocale): string {
  const id = asNumber(param(command, 0), 1);
  const name = asString(param(command, 1));
  const origin = asNumber(param(command, 2), 0);
  const designation = asNumber(param(command, 3), 0);
  const x = asNumber(param(command, 4), 0);
  const y = asNumber(param(command, 5), 0);
  const zoomX = asNumber(param(command, 6), 100);
  const zoomY = asNumber(param(command, 7), 100);
  const opacity = asNumber(param(command, 8), 255);
  const blend = asNumber(param(command, 9), 0);
  const position = designation === 0
    ? `(${x}, ${y})`
    : `${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
  return [
    `${pick(locale, 'Picture', '图片')} #${id}`,
    name.length > 0 ? name : pick(locale, '(no image)', '（无图像）'),
    label(ORIGIN_LABELS, origin, locale, `#${origin}`),
    position,
    `zoom ${zoomX}% × ${zoomY}%`,
    `opacity ${opacity}`,
    label(BLEND_LABELS, blend, locale, `#${blend}`)
  ].join(' · ');
}

function formatMovePicture(command: RmvaEventCommand, locale: EventCommandLocale): string {
  const id = asNumber(param(command, 0), 1);
  const origin = asNumber(param(command, 2), 0);
  const designation = asNumber(param(command, 3), 0);
  const x = asNumber(param(command, 4), 0);
  const y = asNumber(param(command, 5), 0);
  const zoomX = asNumber(param(command, 6), 100);
  const zoomY = asNumber(param(command, 7), 100);
  const opacity = asNumber(param(command, 8), 255);
  const blend = asNumber(param(command, 9), 0);
  const duration = asNumber(param(command, 10), 60);
  const wait = asBoolean(param(command, 11));
  const position = designation === 0
    ? `(${x}, ${y})`
    : `${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
  return [
    `${pick(locale, 'Picture', '图片')} #${id}`,
    label(ORIGIN_LABELS, origin, locale, `#${origin}`),
    position,
    `zoom ${zoomX}% × ${zoomY}%`,
    `opacity ${opacity}`,
    label(BLEND_LABELS, blend, locale, `#${blend}`),
    `${duration}f`,
    wait ? pick(locale, 'wait', '等待') : pick(locale, 'no wait', '不等待')
  ].join(' · ');
}

function formatScript(
  command: RmvaEventCommand,
  locale: EventCommandLocale
): { detail: string; lines: readonly string[] } {
  const text = asString(param(command, 0));
  const lines = text.split(/\r?\n/);
  if (lines.length <= 1) {
    return {
      detail: text.length > 0 ? formatLine(text) : pick(locale, '(empty)', '（空）'),
      lines: []
    };
  }
  return { detail: `${lines.length} ${pick(locale, 'lines', '行')}`, lines };
}

// --- Per-code detail -------------------------------------------------------

function formatCommandDetail(command: RmvaEventCommand, locale: EventCommandLocale): string {
  if (NO_DETAIL_CODES.has(command.code)) return '';

  switch (command.code) {
    case 101: {
      const face = asString(param(command, 0));
      const faceIndex = asNumber(param(command, 1), 0);
      const background = asNumber(param(command, 2), 0);
      const position = asNumber(param(command, 3), 2);
      const faceText = face.length > 0 ? `${face}[${faceIndex}]` : pick(locale, '(none)', '（无）');
      return `${pick(locale, 'Face', '头像')}: ${faceText} · ${pick(locale, 'Window', '窗口')}: ${label(BACKGROUND_LABELS, background, locale, `#${background}`)} · ${pick(locale, 'Position', '位置')}: ${label(POSITION_LABELS, position, locale, `#${position}`)}`;
    }
    case 102:
      return formatChoices(command, locale);
    case 105: {
      const speed = asNumber(param(command, 0), 2);
      const noFast = asBoolean(param(command, 1));
      return `${pick(locale, 'Speed', '速度')}: ${speed}${noFast ? ` · ${pick(locale, 'no fast-forward', '禁止快进')}` : ''}`;
    }
    case 108:
      return formatValue(param(command, 0), locale);
    case 111:
      return formatCondition(command, locale);
    case 117:
      return `${pick(locale, 'Common event', '公共事件')} #${asNumber(param(command, 0), 1)}`;
    case 118:
      return `${pick(locale, 'Label', '标签')}: ${formatValue(param(command, 0), locale)}`;
    case 119:
      return `${pick(locale, 'Jump to label', '跳转标签')}: ${formatValue(param(command, 0), locale)}`;
    case 121: {
      const start = asNumber(param(command, 0), 1);
      const end = asNumber(param(command, 1), start);
      const value = asNumber(param(command, 2), 0);
      return `${formatSwitchRange(start, end, locale)} = ${formatState(value, locale)}`;
    }
    case 122: {
      const start = asNumber(param(command, 0), 1);
      const end = asNumber(param(command, 1), start);
      const operation = asNumber(param(command, 2), 0);
      return `${formatVariableRange(start, end, locale)} ${formatVariableOperation(operation)} ${formatVariableOperand(command, locale)}`;
    }
    case 123: {
      const ch = asString(param(command, 0)) || 'A';
      const value = asNumber(param(command, 1), 0);
      return `${pick(locale, 'Self switch', '独立开关')} ${ch} = ${formatState(value, locale)}`;
    }
    case 124: {
      const operation = asNumber(param(command, 0), 0);
      const seconds = asNumber(param(command, 1), 0);
      return operation === 0
        ? `${formatTimerOperation(operation, locale)} ${seconds}s`
        : formatTimerOperation(operation, locale);
    }
    case 125: {
      const operation = asNumber(param(command, 0), 0);
      const operandType = asNumber(param(command, 1), 0);
      const operand = asNumber(param(command, 2), 0);
      return `${pick(locale, 'Gold', '金钱')} ${formatOperation(operation, locale)} ${formatOperand(operandType, operand, locale)}`;
    }
    case 126:
    case 127:
    case 128: {
      const dataId = asNumber(param(command, 0), 1);
      const operation = asNumber(param(command, 1), 0);
      const operandType = asNumber(param(command, 2), 0);
      const operand = asNumber(param(command, 3), 1);
      const includeEquip = asBoolean(param(command, 4));
      const kind = command.code === 126
        ? pick(locale, 'Item', '物品')
        : command.code === 127
          ? pick(locale, 'Weapon', '武器')
          : pick(locale, 'Armor', '防具');
      return `${kind} #${dataId} ${formatOperation(operation, locale)} ${formatOperand(operandType, operand, locale)}${includeEquip ? ` · ${pick(locale, 'include equipped', '包含已装备')}` : ''}`;
    }
    case 129: {
      const actorId = asNumber(param(command, 0), 1);
      const operation = asNumber(param(command, 1), 0);
      const initialize = asBoolean(param(command, 2));
      return `${pick(locale, 'Party', '队伍')} ${formatPartyOperation(operation, locale)} ${pick(locale, 'Actor', '角色')} #${actorId}${initialize ? ` · ${pick(locale, 'initialize', '初始化')}` : ''}`;
    }
    case 132:
    case 133:
    case 241:
    case 245:
    case 249:
    case 250:
      return formatValue(param(command, 0), locale);
    case 134:
      return `${pick(locale, 'Save access', '存档许可')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'enable', '允许', 'disable', '禁止')}`;
    case 135:
      return `${pick(locale, 'Menu access', '菜单许可')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'enable', '允许', 'disable', '禁止')}`;
    case 136:
      return `${pick(locale, 'Encounter', '遇敌')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'enable', '允许', 'disable', '禁止')}`;
    case 137:
      return `${pick(locale, 'Formation access', '编队许可')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'enable', '允许', 'disable', '禁止')}`;
    case 138:
      return formatValue(param(command, 0), locale);
    case 201: {
      const designation = asNumber(param(command, 0), 0);
      const mapId = asNumber(param(command, 1), 1);
      const x = asNumber(param(command, 2), 0);
      const y = asNumber(param(command, 3), 0);
      const direction = asNumber(param(command, 4), 0);
      const fade = asNumber(param(command, 5), 0);
      const position = designation === 0
        ? `${pick(locale, 'Map', '地图')} #${mapId} (${x}, ${y})`
        : `${pick(locale, 'Map var', '地图变量')} #${mapId}, ${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
      return `${position} · ${pick(locale, 'Direction', '朝向')}: ${formatDirection(direction, locale)} · ${pick(locale, 'Fade', '淡入淡出')}: ${formatFade(fade, locale)}`;
    }
    case 202: {
      const vehicle = asNumber(param(command, 0), 0);
      const designation = asNumber(param(command, 1), 0);
      const x = asNumber(param(command, 2), 0);
      const y = asNumber(param(command, 3), 0);
      const position = designation === 0
        ? `(${x}, ${y})`
        : `${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
      return `${formatVehicle(vehicle, locale)}: ${position}`;
    }
    case 203: {
      const eventId = asNumber(param(command, 0), 0);
      const designation = asNumber(param(command, 1), 0);
      const x = asNumber(param(command, 2), 0);
      const y = asNumber(param(command, 3), 0);
      const direction = asNumber(param(command, 4), 0);
      const target = eventId === 0
        ? pick(locale, 'This event', '本事件')
        : `${pick(locale, 'Event', '事件')} #${eventId}`;
      if (designation === 2) return `${target}: ${pick(locale, 'swap with Event', '与事件交换')} #${x}`;
      const position = designation === 0
        ? `(${x}, ${y})`
        : `${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
      return `${target}: ${position} · ${pick(locale, 'Direction', '朝向')}: ${formatDirection(direction, locale)}`;
    }
    case 204: {
      const direction = asNumber(param(command, 0), 2);
      const distance = asNumber(param(command, 1), 1);
      const speed = asNumber(param(command, 2), 4);
      return `${pick(locale, 'Scroll', '滚动')} ${formatDirection(direction, locale)} ${distance} ${pick(locale, 'tiles', '格')} · ${pick(locale, 'Speed', '速度')} ${speed}`;
    }
    case 205: {
      const charId = asNumber(param(command, 0), 0);
      return `${formatTarget(charId, locale)}: ${formatValue(param(command, 1), locale)}`;
    }
    case 211:
      return `${pick(locale, 'Transparency', '透明度')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'transparent', '透明', 'normal', '正常')}`;
    case 212: {
      const target = asNumber(param(command, 0), 0);
      const animationId = asNumber(param(command, 1), 1);
      const wait = asBoolean(param(command, 2));
      return `${pick(locale, 'Target', '目标')}: ${formatTarget(target, locale)} · ${pick(locale, 'Animation', '动画')} #${animationId}${wait ? ` · ${pick(locale, 'wait', '等待')}` : ''}`;
    }
    case 213: {
      const target = asNumber(param(command, 0), 0);
      const balloonId = asNumber(param(command, 1), 1);
      const wait = asBoolean(param(command, 2));
      return `${pick(locale, 'Target', '目标')}: ${formatTarget(target, locale)} · ${pick(locale, 'Balloon', '气球')} #${balloonId}${wait ? ` · ${pick(locale, 'wait', '等待')}` : ''}`;
    }
    case 216:
      return `${pick(locale, 'Player followers', '玩家跟随者')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'show', '显示', 'hide', '隐藏')}`;
    case 223:
    case 224: {
      const duration = asNumber(param(command, 1), 60);
      const wait = asBoolean(param(command, 2));
      return `${formatValue(param(command, 0), locale)} · ${duration}f${wait ? ` · ${pick(locale, 'wait', '等待')}` : ''}`;
    }
    case 225: {
      const power = asNumber(param(command, 0), 5);
      const speed = asNumber(param(command, 1), 5);
      const duration = asNumber(param(command, 2), 60);
      return `${pick(locale, 'Power', '强度')} ${power} · ${pick(locale, 'Speed', '速度')} ${speed} · ${duration}f`;
    }
    case 230:
      return `${asNumber(param(command, 0), 60)}f`;
    case 231:
      return formatShowPicture(command, locale);
    case 232:
      return formatMovePicture(command, locale);
    case 233:
      return `${pick(locale, 'Picture', '图片')} #${asNumber(param(command, 0), 1)} · ${pick(locale, 'Speed', '速度')} ${asNumber(param(command, 1), 0)}`;
    case 234: {
      const duration = asNumber(param(command, 2), 60);
      const wait = asBoolean(param(command, 3));
      return `${pick(locale, 'Picture', '图片')} #${asNumber(param(command, 0), 1)} · ${formatValue(param(command, 1), locale)} · ${duration}f${wait ? ` · ${pick(locale, 'wait', '等待')}` : ''}`;
    }
    case 235:
      return `${pick(locale, 'Picture', '图片')} #${asNumber(param(command, 0), 1)}`;
    case 236: {
      const power = asNumber(param(command, 1), 5);
      const duration = asNumber(param(command, 2), 60);
      const wait = asBoolean(param(command, 3));
      return `${formatValue(param(command, 0), locale)} · ${pick(locale, 'Power', '强度')} ${power} · ${duration}f${wait ? ` · ${pick(locale, 'wait', '等待')}` : ''}`;
    }
    case 242:
    case 246:
      return `${asNumber(param(command, 0), 0)}s`;
    case 261:
      return `${pick(locale, 'Movie', '影片')}: ${formatValue(param(command, 0), locale)}`;
    case 281:
      return `${pick(locale, 'Map name display', '地图名称显示')}: ${formatFlag(asNumber(param(command, 0), 0), locale, 'show', '显示', 'hide', '隐藏')}`;
    case 282:
      return `${pick(locale, 'Tileset', '图块组')} #${asNumber(param(command, 0), 1)}`;
    case 283:
      return `${pick(locale, 'Battleback', '战斗背景')}: ${formatValue(param(command, 0), locale)} / ${formatValue(param(command, 1), locale)}`;
    case 284: {
      const name = asString(param(command, 0));
      const loopX = asBoolean(param(command, 1));
      const loopY = asBoolean(param(command, 2));
      const scrollX = asNumber(param(command, 3), 0);
      const scrollY = asNumber(param(command, 4), 0);
      const loops = [loopX ? 'X' : '', loopY ? 'Y' : ''].filter((entry) => entry.length > 0).join('');
      return `${pick(locale, 'Parallax', '远景')}: ${name.length > 0 ? name : pick(locale, '(none)', '（无）')}${loops.length > 0 ? ` · ${pick(locale, 'loop', '循环')} ${loops}` : ''} · ${pick(locale, 'scroll', '滚动')} ${scrollX}, ${scrollY}`;
    }
    case 285: {
      const variableId = asNumber(param(command, 0), 1);
      const infoType = asNumber(param(command, 1), 0);
      const designation = asNumber(param(command, 2), 0);
      const x = asNumber(param(command, 3), 0);
      const y = asNumber(param(command, 4), 0);
      const position = designation === 0
        ? `(${x}, ${y})`
        : `${pick(locale, 'X var', 'X变量')} #${x}, ${pick(locale, 'Y var', 'Y变量')} #${y}`;
      return `${pick(locale, 'Variable', '变量')} #${variableId} = ${formatInfoType(infoType, locale)} · ${position}`;
    }
    case 301: {
      const troopId = asNumber(param(command, 0), 1);
      const canEscape = asBoolean(param(command, 1));
      const canLose = asBoolean(param(command, 2));
      return `${pick(locale, 'Troop', '敌群')} #${troopId} · ${pick(locale, 'Escape', '逃跑')}: ${canEscape ? pick(locale, 'yes', '是') : pick(locale, 'no', '否')} · ${pick(locale, 'Lose', '失败')}: ${canLose ? pick(locale, 'yes', '是') : pick(locale, 'no', '否')}`;
    }
    case 302: {
      const goodsType = asNumber(param(command, 0), 0);
      const itemId = asNumber(param(command, 1), 1);
      const priceType = asNumber(param(command, 2), 0);
      const price = asNumber(param(command, 3), 0);
      const purchaseOnly = asBoolean(param(command, 4));
      return `${formatShopGood(goodsType, itemId, priceType, price, locale)}${purchaseOnly ? ` · ${pick(locale, 'purchase only', '仅购买')}` : ''}`;
    }
    case 303:
      return `${pick(locale, 'Actor', '角色')} #${asNumber(param(command, 0), 1)} · ${pick(locale, 'max', '最多')} ${asNumber(param(command, 1), 8)} ${pick(locale, 'chars', '字符')}`;
    case 311:
    case 312:
    case 315:
    case 316: {
      const designation = asNumber(param(command, 0), 0);
      const actorId = asNumber(param(command, 1), 0);
      const operation = asNumber(param(command, 2), 0);
      const operandType = asNumber(param(command, 3), 0);
      const operand = asNumber(param(command, 4), 0);
      const allowKnockout = asBoolean(param(command, 5));
      const stat = command.code === 311
        ? 'HP'
        : command.code === 312
          ? 'MP'
          : command.code === 315
            ? 'EXP'
            : pick(locale, 'Level', '等级');
      return `${formatActorTarget(designation, actorId, locale)}: ${stat} ${formatOperation(operation, locale)} ${formatOperand(operandType, operand, locale)}${allowKnockout ? ` · ${pick(locale, 'allow knockout', '允许战斗不能')}` : ''}`;
    }
    case 313: {
      const designation = asNumber(param(command, 0), 0);
      const actorId = asNumber(param(command, 1), 0);
      const operation = asNumber(param(command, 2), 0);
      const stateId = asNumber(param(command, 3), 1);
      return `${formatActorTarget(designation, actorId, locale)}: ${formatActorOperation(operation, locale)} ${pick(locale, 'State', '状态')} #${stateId}`;
    }
    case 314: {
      const designation = asNumber(param(command, 0), 0);
      const actorId = asNumber(param(command, 1), 0);
      return `${formatActorTarget(designation, actorId, locale)}: ${pick(locale, 'recover all', '完全恢复')}`;
    }
    case 317: {
      const designation = asNumber(param(command, 0), 0);
      const actorId = asNumber(param(command, 1), 0);
      const paramId = asNumber(param(command, 2), 0);
      const operation = asNumber(param(command, 3), 0);
      const operandType = asNumber(param(command, 4), 0);
      const operand = asNumber(param(command, 5), 0);
      return `${formatActorTarget(designation, actorId, locale)}: ${formatParamId(paramId, locale)} ${formatOperation(operation, locale)} ${formatOperand(operandType, operand, locale)}`;
    }
    case 318: {
      const designation = asNumber(param(command, 0), 0);
      const actorId = asNumber(param(command, 1), 0);
      const operation = asNumber(param(command, 2), 0);
      const skillId = asNumber(param(command, 3), 1);
      return `${formatActorTarget(designation, actorId, locale)}: ${formatActorOperation(operation, locale)} ${pick(locale, 'Skill', '技能')} #${skillId}`;
    }
    case 319: {
      const actorId = asNumber(param(command, 0), 1);
      const slotId = asNumber(param(command, 1), 0);
      const itemId = asNumber(param(command, 2), 0);
      return `${pick(locale, 'Actor', '角色')} #${actorId}: ${formatSlot(slotId, locale)} = ${itemId === 0 ? pick(locale, '(empty)', '（空）') : `${pick(locale, 'Item', '物品')} #${itemId}`}`;
    }
    case 320:
      return `${pick(locale, 'Actor', '角色')} #${asNumber(param(command, 0), 1)}: ${pick(locale, 'name', '名字')} = ${formatValue(param(command, 1), locale)}`;
    case 321:
      return `${pick(locale, 'Actor', '角色')} #${asNumber(param(command, 0), 1)}: ${pick(locale, 'class', '职业')} = #${asNumber(param(command, 1), 1)}`;
    case 322: {
      const actorId = asNumber(param(command, 0), 1);
      const characterName = asString(param(command, 1));
      const characterIndex = asNumber(param(command, 2), 0);
      const faceName = asString(param(command, 3));
      const faceIndex = asNumber(param(command, 4), 0);
      return `${pick(locale, 'Actor', '角色')} #${actorId}: ${pick(locale, 'character', '行走图')} ${characterName.length > 0 ? `${characterName}[${characterIndex}]` : pick(locale, '(none)', '（无）')} · ${pick(locale, 'face', '头像')} ${faceName.length > 0 ? `${faceName}[${faceIndex}]` : pick(locale, '(none)', '（无）')}`;
    }
    case 323: {
      const vehicle = asNumber(param(command, 0), 0);
      const characterName = asString(param(command, 1));
      const characterIndex = asNumber(param(command, 2), 0);
      return `${formatVehicle(vehicle, locale)}: ${characterName.length > 0 ? `${characterName}[${characterIndex}]` : pick(locale, '(none)', '（无）')}`;
    }
    case 324:
      return `${pick(locale, 'Actor', '角色')} #${asNumber(param(command, 0), 1)}: ${pick(locale, 'nickname', '昵称')} = ${formatValue(param(command, 1), locale)}`;
    case 331:
    case 332: {
      const enemyIndex = asNumber(param(command, 0), -1);
      const operation = asNumber(param(command, 1), 0);
      const operandType = asNumber(param(command, 2), 0);
      const operand = asNumber(param(command, 3), 0);
      const allowKnockout = asBoolean(param(command, 4));
      const stat = command.code === 331 ? 'HP' : 'MP';
      return `${formatEnemyTarget(enemyIndex, locale)}: ${stat} ${formatOperation(operation, locale)} ${formatOperand(operandType, operand, locale)}${allowKnockout ? ` · ${pick(locale, 'allow knockout', '允许战斗不能')}` : ''}`;
    }
    case 333: {
      const enemyIndex = asNumber(param(command, 0), -1);
      const operation = asNumber(param(command, 1), 0);
      const stateId = asNumber(param(command, 2), 1);
      return `${formatEnemyTarget(enemyIndex, locale)}: ${formatActorOperation(operation, locale)} ${pick(locale, 'State', '状态')} #${stateId}`;
    }
    case 334: {
      const enemyIndex = asNumber(param(command, 0), -1);
      return `${formatEnemyTarget(enemyIndex, locale)}: ${pick(locale, 'recover all', '完全恢复')}`;
    }
    case 335: {
      const enemyIndex = asNumber(param(command, 0), -1);
      return `${formatEnemyTarget(enemyIndex, locale)}: ${pick(locale, 'appear', '出现')}`;
    }
    case 336: {
      const enemyIndex = asNumber(param(command, 0), -1);
      const newEnemyId = asNumber(param(command, 1), 1);
      return `${formatEnemyTarget(enemyIndex, locale)}: ${pick(locale, 'transform to', '变身为')} #${newEnemyId}`;
    }
    case 337: {
      const enemyIndex = asNumber(param(command, 0), -1);
      const animationId = asNumber(param(command, 1), 1);
      return `${formatEnemyTarget(enemyIndex, locale)}: ${pick(locale, 'Animation', '动画')} #${animationId}`;
    }
    case 339: {
      const battlerType = asNumber(param(command, 0), 0);
      const battlerIndexOrId = asNumber(param(command, 1), 0);
      const skillId = asNumber(param(command, 2), 1);
      const priority = asNumber(param(command, 3), 0);
      return `${formatBattlerType(battlerType, locale)} #${battlerIndexOrId}: ${pick(locale, 'force', '强制')} ${pick(locale, 'Skill', '技能')} #${skillId} · ${formatPriority(priority, locale)}`;
    }
    case 401:
    case 405:
    case 408:
    case 655:
      return formatValue(param(command, 0), locale);
    case 402: {
      const choiceIndex = asNumber(param(command, 0), 0);
      const name = asString(param(command, 1));
      return `${pick(locale, 'When', '当')} ${name.length > 0 ? name : `#${choiceIndex}`}`;
    }
    case 403:
      return pick(locale, 'When Cancel', '当取消');
    case 404:
    case 412:
      return pick(locale, 'Branch End', '分支结束');
    case 411:
      return pick(locale, 'Else', '除此之外');
    case 413:
      return pick(locale, 'Repeat Above', '重复以上');
    case 505:
      return formatValue(param(command, 0), locale);
    case 605: {
      const goodsType = asNumber(param(command, 0), 0);
      const itemId = asNumber(param(command, 1), 1);
      const priceType = asNumber(param(command, 2), 0);
      const price = asNumber(param(command, 3), 0);
      return formatShopGood(goodsType, itemId, priceType, price, locale);
    }
    default:
      return command.parameters.length > 0 ? formatValue(command.parameters, locale) : '';
  }
}

// --- Public projection -----------------------------------------------------

function rowKind(code: number): EventCommandRowKind {
  if (BRANCH_CODES.has(code)) return 'branch';
  if (CONTINUATION_CODES.has(code)) return 'continuation';
  return 'command';
}

/**
 * Project a flat command list (as produced by `flowToCommandList`) into rows in
 * execution order. Code 0 is the implicit event terminator and is not a row,
 * matching the RMVA command-list presentation.
 */
export function describeEventCommands(
  list: readonly RmvaEventCommand[],
  locale: EventCommandLocale
): EventCommandDisplayRow[] {
  const rows: EventCommandDisplayRow[] = [];
  const references = new Map<number, Record<string, unknown>>();
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (typeof value !== 'object' || value === null) return;
    for (const [key, entry] of Object.entries(value)) {
      if (key === '__id' && typeof entry === 'number') references.set(entry, Object.fromEntries(Object.entries(value)));
      collect(entry);
    }
  };
  collect(list);
  const resolve = (value: unknown, active = new Set<number>()): unknown => {
    if (Array.isArray(value)) return value.map(entry => resolve(entry, active));
    if (typeof value !== 'object' || value === null) return value;
    if ('__ref' in value && typeof value.__ref === 'number') {
      const target = references.get(value.__ref);
      if (target && !active.has(value.__ref)) return resolve(target, new Set(active).add(value.__ref));
    }
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, resolve(entry, active)]));
  };

  list.forEach((original, index) => {
    const command = { ...original, parameters: original.parameters.map(value => resolve(value)) };
    if (command.code === 0) return;

    let detail: string;
    let lines: readonly string[] = [];

    if (command.code === 355) {
      const script = formatScript(command, locale);
      detail = script.detail;
      lines = script.lines;
    } else {
      detail = formatCommandDetail(command, locale);
    }

    rows.push({
      key: `${index}:${command.code}`,
      code: command.code,
      indent: Math.max(0, Math.trunc(command.indent)),
      kind: rowKind(command.code),
      label: eventCommandDisplayLabel(command.code, locale),
      detail: detail === eventCommandDisplayLabel(command.code, locale) ? '' : detail,
      lines
    });
  });

  return rows;
}
