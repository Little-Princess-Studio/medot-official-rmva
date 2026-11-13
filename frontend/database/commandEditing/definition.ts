import type { RmvaEventCommand } from '../../eventCommands';
import { type CommandFieldDefinition, selectField, refField, options, text, yesNo } from './types';
import type { EventCommandLocale } from '../eventCommandDisplay';
import { conditionFields } from './conditionFields';
import { valueFields } from './valueFields';
import { presentationFields } from './presentationFields';
import { compoundFields } from './moveFields';
import { eventParameterName } from '../eventParameterNames';

export function commandDefinition(command: RmvaEventCommand, locale: EventCommandLocale): CommandFieldDefinition {
  if ([0,112,113,115,206,214,217,221,222,243,244,251,340,351,352,353,354,403,404,411,412,413,601,602,603,604].includes(command.code)) return { fields: [] };
  const context = { command, locale };
  if (command.code === 301) return {
    fields: [selectField(0,text(locale,'Troop source','敌群来源'),options(locale,['Direct|直接指定','Variable|变量指定','Random encounter|随机遇敌'])),...(command.parameters[0] === 2 ? [] : [refField(1,text(locale,'Troop','敌群'),command.parameters[0] === 1 ? 'variables' : 'troops')]),selectField(2,text(locale,'Can escape','允许逃跑'),yesNo(locale)),selectField(3,text(locale,'Can lose','允许失败'),yesNo(locale))],
    change(parameters,index,value) { const next = [...parameters]; next[index] = value; if (index === 0 && value !== parameters[index]) next[1] = 1; return next; }
  };
  if ([402,505,605].includes(command.code)) return { fields: [] }; // Edited through the owning choices/route/shop header.
  return conditionFields(context) ?? valueFields(context) ?? presentationFields(context) ?? compoundFields(context) ?? {
    fields: command.parameters.map((_, index) => ({ kind: 'readonly', index, label: eventParameterName(command,index,locale), message: locale === 'zh-CN' ? '此指令为扩展指令，保留原始参数。' : 'Extension command: original parameters preserved.' }))
  };
}
