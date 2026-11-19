<script setup lang="ts">
import { inject, ref } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { PROJECT_SAVE_KEY, launchProjectTarget, listProjectRunTargets, getProjectScriptSource } from '@core/services/projectRun';
import { confirmAction } from '@core/services/dialogSystem';
import { i18n } from '@core/i18n';
import { readFile } from '@tauri-apps/plugin-fs';
import { safeWriteFile } from '@core/services/persistence';
import { joinPaths } from '@core/utils/path';
import { resolveRmvaProjectRoot } from '../rmvaProjectRoot';
import { RMVA_DATABASE_FILES } from '../importer';

const props = defineProps<{ troopId: number }>();
const save = inject(PROJECT_SAVE_KEY);
const store = useProjectStore();
const database = useDatabaseStore();
const busy = ref(false);
const error = ref('');
const text = (en: string, zh: string): string => i18n.global.locale.value === 'zh-CN' ? zh : en;
async function run(): Promise<void> {
  if (!save || busy.value) return;
  busy.value = true; error.value = '';
  try {
    const system = database.getRow('system', '1');
    if (!system || !database.getRow('troops', String(props.troopId))) throw new Error(text('Select an existing troop.', '请选择有效敌群。'));
    const source = getProjectScriptSource(store.project);
    const unregistered = source?.order ? (await source.order.load()).unregistered ?? [] : [];
    if (unregistered.length && !await confirmAction(text('These scripts will not execute:\n', '以下脚本不会执行：\n') + unregistered.join('\n'), text('Continue battle test?', '继续战斗测试？'))) return;
    const target = (await listProjectRunTargets(store.project)).find(candidate => candidate.id === 'rmva-native');
    if (!target) throw new Error(text('Native VX Ace runtime is unavailable.', '未找到原生 VX Ace 运行目标。'));
    database.setRow('system', '1', { ...system, testTroopId: props.troopId });
    const pid = await launchProjectTarget(store.project, target, async () => {
      if (!await save()) return false;
      const root = await resolveRmvaProjectRoot(store.project.projectPath);
      for (const file of RMVA_DATABASE_FILES) {
        const name = file.path.slice(5);
        await safeWriteFile(joinPaths(root, 'Data', `BT_${name}`), await readFile(joinPaths(root, 'Data', name)), store.project.projectPath);
      }
      return true;
    }, ['btest']);
    if (pid === null) error.value = text('Save failed; battle test was not started.', '保存失败，未启动战斗测试。');
  } catch (cause: unknown) { error.value = cause instanceof Error ? cause.message : String(cause); }
  finally { busy.value = false; }
}
</script>
<template>
  <div class="battle-test-control">
    <button
      type="button"
      :disabled="busy || !save || troopId < 1"
      @click="run"
    >
      {{ busy ? text('Starting…', '正在启动…') : text('Battle test', '战斗测试') }}
    </button>
    <p
      v-if="error"
      role="alert"
    >
      {{ error }}
    </p>
  </div>
</template>
<style scoped>
.battle-test-control button { padding: 6px 12px; background: var(--medot-raised, #21262d); color: var(--medot-text-strong, #e6edf3); border: 1px solid var(--medot-border-strong, #484f58); border-radius: var(--ui-radius, 0px); cursor: pointer; }
.battle-test-control button:disabled { opacity: .5; cursor: default; }
.battle-test-control button:focus-visible { outline: 2px solid var(--medot-accent, #58a6ff); }
.battle-test-control p { color: var(--medot-danger-text, #ff7b72); overflow-wrap: anywhere; }
</style>
