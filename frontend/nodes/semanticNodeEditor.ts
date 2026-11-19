import { createApp, h, ref, type App } from 'vue';
import { i18n } from '@core/i18n';
import type { MedotPluginFactory, NodePort } from '@core/plugins/types/sdk';
import { eventCommandDisplayLabel } from '../database/eventCommandDisplay';
import RmvaNodeCommandEditor from '../components/RmvaNodeCommandEditor.vue';

const FUNCTION_CATEGORIES = [
  { en: 'Dialogue and input', zh: '对话与输入', codes: [101,102,103,104,105,303] },
  { en: 'Flow control', zh: '流程控制', codes: [111,112,113,115,117,118,119,230] },
  { en: 'Switches, variables and timers', zh: '开关、变量与计时器', codes: [121,122,123,124] },
  { en: 'Inventory and party', zh: '物品与队伍', codes: [125,126,127,128,129] },
  { en: 'Actor attributes and skills', zh: '角色属性与技能', codes: [311,312,313,314,315,316,317,318,319,321] },
  { en: 'Movement and positioning', zh: '移动与位置', codes: [201,202,203,204,205,206,216,217,285] },
  { en: 'Appearance and map effects', zh: '外观与地图表现', codes: [211,212,213,214,281,282,283,284,320,322,323,324] },
  { en: 'Pictures', zh: '图片操作', codes: [231,232,233,234,235] },
  { en: 'Screen and weather effects', zh: '画面与天气效果', codes: [138,221,222,223,224,225,236] },
  { en: 'Audio and movies', zh: '音频与影片', codes: [132,133,241,242,243,244,245,246,249,250,251,261] },
  { en: 'Battle', zh: '战斗', codes: [301,331,332,333,334,335,336,337,339,340] },
  { en: 'Menus, shops and game settings', zh: '菜单、商店与游戏设置', codes: [134,135,136,137,302,351,352,353,354] },
  { en: 'Scripts and comments', zh: '脚本与注释', codes: [108,355] }
] as const;

export function localizedPort(port: NodePort): NodePort {
  const labels: Readonly<Record<string, string>> = { in: '输入', out: '下一步', body: '内部', then: '条件成立', else: '否则', loopBody: '循环体', cancel: '取消', win: '胜利', escape: '逃跑', lose: '失败' };
  const chinese = i18n.global.locale.value === 'zh-CN';
  return { ...port, label: chinese ? labels[port.id] ?? (port.id.startsWith('when') ? `选项 ${Number(port.id.slice(4)) + 1}` : port.label) : port.label };
}

/** Keep serialization and handles from the original factory; share legacy editing. */
export function withSemanticNodeEditor(factory: MedotPluginFactory, code: number): MedotPluginFactory {
  return editor => {
    const plugin = factory(editor);
    let app: App | null = null;
    let commandCode = code;
    const revision = ref(0);
    return {
      ...plugin,
      metadata: {
        ...plugin.metadata,
        icon: plugin.metadata.icon && plugin.metadata.icon !== '?' ? plugin.metadata.icon : ({101:'💬',102:'☷',103:'123',104:'▣',105:'≡',108:'✎',117:'↗',124:'◷',134:'▣',135:'☷',136:'⚔',137:'♟',204:'↔',206:'♜',211:'◐',212:'✦',213:'☁',214:'⌫',216:'♟',217:'⇥',221:'◑',222:'◐',241:'♫',242:'♫',243:'▣',244:'↶',245:'♪',246:'♪',249:'♫',250:'♪',251:'■',261:'▶',281:'≡',282:'▦',283:'▧',284:'▧',285:'⌖',302:'▣',311:'♥',312:'◆',313:'✦',314:'♥',315:'↑',316:'↑',317:'▥',318:'✦',319:'⚔',320:'✎',321:'♟',323:'♜',324:'✎',331:'♥',332:'◆',333:'✦',334:'♥',335:'♟',336:'↻',337:'✦',339:'⚔',340:'■',351:'☷',352:'▣',353:'■',354:'⌂',355:'{}'}[code] ?? '⚙'),
        hiddenFromPalette: code === 0,
        get category() {
          const zh = i18n.global.locale.value === 'zh-CN';
          const category = FUNCTION_CATEGORIES.find(category => category.codes.some(candidate => candidate === code));
          return category ? (zh ? category.zh : category.en) : (zh ? '扩展指令' : 'Extension commands');
        },
        get name() { return commandCode === 0 ? (i18n.global.locale.value === 'zh-CN' ? 'RGSS 指令' : 'RGSS Command') : eventCommandDisplayLabel(commandCode, i18n.global.locale.value === 'zh-CN' ? 'zh-CN' : 'en'); },
        get description() { return commandCode === 0 ? (i18n.global.locale.value === 'zh-CN' ? '保留原始参数的扩展指令' : 'Extension command with preserved parameters') : eventCommandDisplayLabel(commandCode, i18n.global.locale.value === 'zh-CN' ? 'zh-CN' : 'en'); },
        get inputs() { return plugin.metadata.inputs?.map(localizedPort); },
        get outputs() { return plugin.metadata.outputs?.map(localizedPort); }
      },
      async onInit(context) {
        if (code === 0 && typeof context.params.code === 'number') commandCode = context.params.code;
        await plugin.onInit?.(context);
      },
      render(container, context) {
        app?.unmount();
        app = createApp({ render: () => h(RmvaNodeCommandEditor, { editor, nodeId: context.id, revision: revision.value }) });
        app.use(i18n);
        app.mount(container);
      },
      onParamsChange() { revision.value++; },
      onUnmount() { app?.unmount(); app = null; plugin.onUnmount?.(); }
    };
  };
}
