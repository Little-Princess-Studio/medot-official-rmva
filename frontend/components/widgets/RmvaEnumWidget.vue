<script setup lang="ts">
import { computed } from 'vue';
import { i18n } from '@core/i18n';
import type { FieldSchema } from '@core/schema/types';
const props=defineProps<{field:FieldSchema;modelValue:unknown}>();
const emit=defineEmits<{(event:'update:modelValue',value:unknown):void}>();
const values:Readonly<Record<string,readonly [number,string,string][]>>={
  scope:[[0,'None','无'],[1,'One enemy','敌方单体'],[2,'All enemies','敌方全体'],[3,'One random enemy','随机1个敌人'],[4,'Two random enemies','随机2个敌人'],[5,'Three random enemies','随机3个敌人'],[6,'Four random enemies','随机4个敌人'],[7,'One ally','我方单体'],[8,'All allies','我方全体'],[9,'One fallen ally','我方单体（战斗不能）'],[10,'All fallen allies','我方全体（战斗不能）'],[11,'User','使用者']],
  occasion:[[0,'Always','始终'],[1,'Battle only','仅战斗'],[2,'Menu only','仅菜单'],[3,'Never','不可使用']],hitType:[[0,'Certain hit','必中'],[1,'Physical','物理'],[2,'Magical','魔法']],itypeId:[[1,'Normal item','普通物品'],[2,'Key item','重要物品']],
  etypeId:[[0,'Weapon','武器'],[1,'Shield','盾牌'],[2,'Head','头部'],[3,'Body','身体'],[4,'Accessory','饰品']],restriction:[[0,'None','无'],[1,'Attack enemies','攻击敌人'],[2,'Attack anyone','攻击任意对象'],[3,'Attack allies','攻击队友'],[4,'Cannot move','无法行动']],autoRemovalTiming:[[0,'None','不自动解除'],[1,'Action end','行动结束'],[2,'Turn end','回合结束']],position:[[0,'Head','头部'],[1,'Center','中心'],[2,'Feet','脚部'],[3,'Screen','全屏']],mode:[[0,'Field','世界地图'],[1,'Area','区域地图']],trigger:[[0,'None','无'],[1,'Autorun','自动执行'],[2,'Parallel','并行处理']]
};
const options=computed(()=>values[props.field.name]??[]);
const chinese=computed(()=>i18n.global.locale.value==='zh-CN');
function change(event:Event):void{if(event.target instanceof HTMLSelectElement)emit('update:modelValue',Number(event.target.value));}
</script>
<template>
  <select
    :value="Number(modelValue)"
    :aria-label="field.label"
    @change="change"
  >
    <option
      v-for="[value,en,zh] in options"
      :key="value"
      :value="value"
    >
      {{ chinese?zh:en }}
    </option>
  </select>
</template>
<style scoped>select{width:100%;padding:7px;border:1px solid var(--medot-border, #30363d);border-radius: var(--ui-radius, 0px);background:var(--medot-canvas, #0d1117);color:var(--medot-text, #c9d1d9);}</style>
