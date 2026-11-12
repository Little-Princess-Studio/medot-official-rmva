import type { EventCommandLocale } from '../eventCommandDisplay';
import type { RmvaEventCommand } from '../../eventCommands';

export interface CommandOption {
  readonly value: string | number | boolean;
  readonly label: string;
}
interface FieldBase { readonly index: number; readonly label: string; }
export type CommandField =
  | (FieldBase & { readonly kind: 'number'; readonly min?: number; readonly max?: number; readonly step?: number; readonly unit?: string })
  | (FieldBase & { readonly kind: 'text'; readonly multiline?: boolean })
  | (FieldBase & { readonly kind: 'select'; readonly options: readonly CommandOption[] })
  | (FieldBase & { readonly kind: 'reference'; readonly source: string; readonly specials?: readonly CommandOption[] })
  | (FieldBase & { readonly kind: 'resource'; readonly directory: string; readonly preview: 'image' | 'audio' | 'video' | 'face' | 'character'; readonly indexParameter?: number })
  | (FieldBase & { readonly kind: 'tone' | 'color' | 'audio'; readonly directory?: string })
  | (FieldBase & { readonly kind: 'readonly'; readonly message: string });

export interface CommandFieldContext {
  readonly command: RmvaEventCommand;
  readonly locale: EventCommandLocale;
}
export const text = (locale: EventCommandLocale, en: string, zh: string): string => locale === 'zh-CN' ? zh : en;
export const numberField = (index: number, label: string, min?: number, max?: number, unit?: string): CommandField => ({ index, label, kind: 'number', min, max, unit });
export const selectField = (index: number, label: string, options: readonly CommandOption[]): CommandField => ({ index, label, kind: 'select', options });
export const refField = (index: number, label: string, source: string, specials?: readonly CommandOption[]): CommandField => ({ index, label, kind: 'reference', source, specials });
export const textField = (index: number, label: string, multiline = false): CommandField => ({ index, label, kind: 'text', multiline });
export const options = (locale: EventCommandLocale, labels: readonly string[], values?: readonly (number | string | boolean)[]): CommandOption[] => labels.map((label, index) => {
  const [en, zh] = label.split('|');
  return { label: text(locale, en, zh ?? en), value: values?.[index] ?? index };
});
export const onOff = (locale: EventCommandLocale): CommandOption[] => options(locale, ['ON|开', 'OFF|关']);
export const yesNo = (locale: EventCommandLocale): CommandOption[] => options(locale, ['No|否', 'Yes|是'], [false, true]);
export const operandOptions = (locale: EventCommandLocale): CommandOption[] => options(locale, ['Constant|常量', 'Variable|变量']);
export const directionOptions = (locale: EventCommandLocale, retain = true): CommandOption[] => options(locale, retain ? ['Keep direction|保持朝向', 'Down|下', 'Left|左', 'Right|右', 'Up|上'] : ['Down|下', 'Left|左', 'Right|右', 'Up|上'], retain ? [0, 2, 4, 6, 8] : [2, 4, 6, 8]);

export interface CommandFieldDefinition {
  readonly fields: readonly CommandField[];
  /** Reset only dependent parameters after an explicit discriminator change. */
  readonly change?: (parameters: readonly unknown[], index: number, value: unknown) => unknown[];
}
