<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { JsonGraph } from '../eventCommands';
import { pageGraph } from '../database/eventPage';
import RmvaCommandReference from './RmvaCommandReference.vue';
import RmvaEventCharacterPicker from './RmvaEventCharacterPicker.vue';
import RmvaMoveRouteEditor from './RmvaMoveRouteEditor.vue';
import RmvaEventTilePicker from './RmvaEventTilePicker.vue';
const props = defineProps<{ modelValue: JsonGraph }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: JsonGraph): void }>();
const chinese = computed(() => i18n.global.locale.value === 'zh-CN');
const label = (en: string, zh: string): string => chinese.value ? zh : en;
const ivars = computed(() => props.modelValue.ivars ?? {});
const condition = computed(() => pageGraph(ivars.value['@condition'],props.modelValue)?.ivars ?? {});
const graphic = computed(() => pageGraph(ivars.value['@graphic'],props.modelValue)?.ivars ?? {});
function set(key: string, value: unknown): void { emit('update:modelValue',{ ...props.modelValue,ivars:{ ...ivars.value,[key]:value } }); }
function nested(key: string, field: string, value: unknown): void {
  const object = pageGraph(ivars.value[key],props.modelValue);
  set(key,{ ...object,ivars:{ ...object?.ivars,[field]:value } });
}
function input(event: Event, key: string, parent?: string): void {
  if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return;
  const value = event.target instanceof HTMLInputElement && event.target.type === 'checkbox' ? event.target.checked : Number(event.target.value);
  if (parent) nested(parent,key,value); else set(key,value);
}
function selfSwitch(event: Event): void { if (event.target instanceof HTMLSelectElement) nested('@condition','@self_switch_ch',event.target.value); }
function graphicType(event: Event): void { if (event.target instanceof HTMLSelectElement) nested('@graphic','@tile_id',event.target.value === '1' ? 1 : 0); }
function selectCharacter(name: string, index: number): void {
  const object = pageGraph(ivars.value['@graphic'],props.modelValue);
  set('@graphic', { ...object, ivars: { ...object?.ivars, '@tile_id': 0, '@character_name': name, '@character_index': index } });
}
const conditions = computed(() => [
  { key:'switch1',name:label('Switch 1','开关1'),source:'switches' },
  { key:'switch2',name:label('Switch 2','开关2'),source:'switches' },
  { key:'variable',name:label('Variable ≥','变量 ≥'),source:'variables' },
  { key:'item',name:label('Item','物品'),source:'items' },
  { key:'actor',name:label('Actor','角色'),source:'actors' }
] as const);
const flags = computed(() => [
  ['@walk_anime',label('Walking animation','步行动画')],['@step_anime',label('Stepping animation','踏步动画')],
  ['@direction_fix',label('Direction fix','固定朝向')],['@through',label('Through','允许穿透')]
]);
const triggerNames = computed(() => chinese.value ? ['确定键','玩家接触','事件接触','自动执行','并行处理'] : ['Action button','Player touch','Event touch','Autorun','Parallel process']);
const movementNames = computed(() => chinese.value ? ['固定','随机','接近','自定义'] : ['Fixed','Random','Approach','Custom']);
const priorityNames = computed(() => chinese.value ? ['在人物下方','与人物相同','在人物上方'] : ['Below characters','Same as characters','Above characters']);
</script>
<template>
  <aside
    class="event-page-settings"
    :aria-label="label('Event page settings','事件页设置')"
  >
    <fieldset>
      <legend>{{ label('Appearance conditions','出现条件') }}</legend>
      <div
        v-for="entry in conditions"
        :key="entry.key"
        class="page-condition"
      >
        <label><input
          type="checkbox"
          :checked="condition[`@${entry.key}_valid`] === true"
          @change="input($event,`@${entry.key}_valid`,'@condition')"
        >{{ entry.name }}</label>
        <div v-if="condition[`@${entry.key}_valid`]">
          <RmvaCommandReference
            :source="entry.source"
            :model-value="condition[`@${entry.key}_id`]"
            @update:model-value="nested('@condition',`@${entry.key}_id`,$event)"
          />
          <input
            v-if="entry.key === 'variable'"
            type="number"
            :aria-label="label('Variable threshold','变量下限')"
            :value="condition['@variable_value']"
            @input="input($event,'@variable_value','@condition')"
          >
        </div>
      </div>
      <label><input
        type="checkbox"
        :checked="condition['@self_switch_valid'] === true"
        @change="input($event,'@self_switch_valid','@condition')"
      >{{ label('Self switch','独立开关') }}</label>
      <select
        v-if="condition['@self_switch_valid']"
        :value="condition['@self_switch_ch']"
        :aria-label="label('Self switch','独立开关')"
        @change="selfSwitch"
      >
        <option
          v-for="key in ['A','B','C','D']"
          :key="key"
        >
          {{ key }}
        </option>
      </select>
    </fieldset>
    <fieldset>
      <legend>{{ label('Graphic','图像') }}</legend>
      <label>{{ label('Graphic type','图像类型') }}<select
        :value="Number(graphic['@tile_id']) > 0 ? 1 : 0"
        @change="graphicType"
      ><option value="0">{{ label('Character','行走图') }}</option><option value="1">{{ label('Tile','图块') }}</option></select></label>
      <label v-if="Number(graphic['@tile_id']) > 0">{{ label('Tile ID','图块编号') }}<input
        type="number"
        min="1"
        max="1023"
        :value="graphic['@tile_id']"
        @input="input($event,'@tile_id','@graphic')"
      ></label>
      <template v-else>
        <RmvaEventCharacterPicker
          :character-name="graphic['@character_name']"
          :character-index="graphic['@character_index']"
          @select="selectCharacter"
        />
        <label>{{ label('Character index','角色序号') }}<input
          type="number"
          min="0"
          max="7"
          :value="graphic['@character_index']"
          @input="input($event,'@character_index','@graphic')"
        ></label>
      </template>
      <RmvaEventTilePicker
        v-if="Number(graphic['@tile_id']) > 0"
        :model-value="Number(graphic['@tile_id'])"
        @update:model-value="nested('@graphic','@tile_id',$event)"
      />
      <label>{{ label('Direction','朝向') }}<select
        :value="graphic['@direction']"
        @change="input($event,'@direction','@graphic')"
      ><option
        v-for="(name,index) in (chinese ? ['下','左','右','上'] : ['Down','Left','Right','Up'])"
        :key="index"
        :value="(index+1)*2"
      >{{ name }}</option></select></label>
      <label>{{ label('Pattern','图案') }}<select
        :value="graphic['@pattern']"
        @change="input($event,'@pattern','@graphic')"
      ><option
        v-for="value in 3"
        :key="value"
        :value="value-1"
      >{{ value }}</option></select></label>
    </fieldset>
    <fieldset>
      <legend>{{ label('Autonomous movement','自主移动') }}</legend>
      <label>{{ label('Type','类型') }}<select
        :value="ivars['@move_type']"
        @change="input($event,'@move_type')"
      ><option
        v-for="(name,index) in movementNames"
        :key="index"
        :value="index"
      >{{ name }}</option></select></label>
      <label>{{ label('Speed','移动速度') }}<select
        :value="ivars['@move_speed']"
        @change="input($event,'@move_speed')"
      ><option
        v-for="value in 6"
        :key="value"
        :value="value"
      >{{ value }}</option></select></label>
      <label>{{ label('Frequency','移动频率') }}<select
        :value="ivars['@move_frequency']"
        @change="input($event,'@move_frequency')"
      ><option
        v-for="value in 5"
        :key="value"
        :value="value"
      >{{ value }}</option></select></label>
      <RmvaMoveRouteEditor
        v-if="ivars['@move_type'] === 3"
        :model-value="ivars['@move_route']"
        @update:model-value="set('@move_route',$event)"
      />
    </fieldset>
    <fieldset>
      <legend>{{ label('Options','选项') }}</legend><label
        v-for="flag in flags"
        :key="flag[0]"
      ><input
        type="checkbox"
        :checked="ivars[flag[0]] === true"
        @change="input($event,flag[0])"
      >{{ flag[1] }}</label>
    </fieldset>
    <fieldset>
      <legend>{{ label('Priority and trigger','优先级与触发方式') }}</legend>
      <label>{{ label('Priority','优先级') }}<select
        :value="ivars['@priority_type']"
        @change="input($event,'@priority_type')"
      ><option
        v-for="(name,index) in priorityNames"
        :key="index"
        :value="index"
      >{{ name }}</option></select></label>
      <label>{{ label('Trigger','触发方式') }}<select
        :value="ivars['@trigger']"
        @change="input($event,'@trigger')"
      ><option
        v-for="(name,index) in triggerNames"
        :key="index"
        :value="index"
      >{{ name }}</option></select></label>
    </fieldset>
  </aside>
</template>
<style scoped>
.event-page-settings { flex: 0 0 340px; width: 340px; box-sizing: border-box; min-height: 0; overflow: auto; padding: 16px; background: var(--medot-surface, #161b22); color: var(--medot-text-strong, #e6edf3); border-right: 1px solid var(--medot-border, #30363d); font-size: 13px; }
fieldset { border: 0; padding: 0 0 16px; margin: 0 0 16px; border-bottom: 1px solid var(--medot-border, #30363d); display: flex; flex-direction: column; gap: 10px; min-width: 0; }
legend { font-weight: 600; font-size: 15px; padding: 0 0 12px; }
label { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
select, input[type='number'] { flex: 1; min-width: 0; padding: 6px 8px; background: var(--medot-canvas, #0d1117); border: 1px solid var(--medot-border-strong, #484f58); color: var(--medot-text-strong, #e6edf3); border-radius: var(--ui-radius, 0px); font: inherit; }
input[type='checkbox'] { accent-color: var(--medot-accent, #58a6ff); }
.page-condition { display: flex; flex-direction: column; gap: 6px; }
:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); outline-offset: 2px; }
@media(max-width:700px) { .event-page-settings { flex-basis: 280px; width: 280px; } }
</style>
