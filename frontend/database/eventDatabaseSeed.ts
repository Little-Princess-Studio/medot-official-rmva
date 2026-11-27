import { registerProjectOpenHook } from '@core/plugins/core/projectHooks';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { getProjectEventService } from '@core/services/EventFileService';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { readRmvaState } from '../projectWorkflow';
import { seedDatabaseCommandDrafts } from './eventDatabaseDrafts';

export function registerRmvaDatabaseCommandSeed(): void {
  registerProjectOpenHook('rmva-support.database-commands', async ({ projectPath, templateId }) => {
    const provider = pluginRegistry.getPlugin('rmva-support');
    if (templateId !== 'rmva' || !provider) return;
    const store = useProjectStore();
    const project = store.project;
    const database = useDatabaseStore();
    const basis = database.database;
    const content = JSON.stringify(basis);
    const { state } = await readRmvaState(projectPath);
    const service = getProjectEventService(projectPath, templateId);
    const seeded = await seedDatabaseCommandDrafts(basis, { commonEvent: id => service.loadEventData(id), troops: state.graphs['Troops.rvdata2'] });
    if (store.project === project && pluginRegistry.getPlugin('rmva-support') === provider && database.database === basis
      && JSON.stringify(basis) === content && JSON.stringify(seeded) !== content) database.database = seeded;
  });
}
