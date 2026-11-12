import { markRaw } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { openDirectoryDialog } from '@core/services/dialogSystem';
import { getEventService } from '@core/services/EventFileService';
import type { CommandHandler, CommandResult } from '@core/plugins/types';
import { exportRmvaProject } from './exporter';
import { RMVA_DATABASE_FILES } from './importer';
import { importMapInfosGraph } from './mapInfos';
import { prepareRmvaProject } from './projectWorkflow';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import FidelityReport from './components/FidelityReport.vue';

/** Export consumes this project's persisted baseline and its current editor snapshot. */
export const exportRmvaProjectCommand: CommandHandler = async (context): Promise<CommandResult | void> => {
  const dir = await openDirectoryDialog(context.translate('app.rmva.selectOutputDir'));
  if (!dir) { context.setStatusMessage('app.rmva.exportCancelled'); return; }
  context.setStatusMessage('app.rmva.exporting');
  try {
    const project = JSON.parse(JSON.stringify(useProjectStore().project)) as ReturnType<typeof useProjectStore>['project'];
    const prepared = await prepareRmvaProject({
      project,
      databaseEntries: useDatabaseStore().collectDatabaseEntries(project.projectPath),
      eventEntries: await getEventService().collectSerializedEntries()
    });
    const output = typeof dir === 'string' ? dir : dir[0];
    const nativeRoot = await resolveRmvaProjectRoot(project.projectPath);
    const normalize = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (normalize(output) === normalize(nativeRoot)) throw new Error('Use Save to update RMProject atomically, or choose another folder to export.');
    const result = await exportRmvaProject(prepared.maps, importMapInfosGraph(prepared.state.graphs['MapInfos.rvdata2']), output, {
      sourceDir: nativeRoot,
      rawTables: new Map(RMVA_DATABASE_FILES.map((file) => [file.tableId, prepared.state.graphs[file.path.slice(5)]])),
      rows: prepared.database,
      ...(prepared.state.graphs['Scripts.rvdata2'] ? { extraGraphs: { 'Scripts.rvdata2': prepared.state.graphs['Scripts.rvdata2'] } } : {})
    });
    if (!result.roundTripEqual) context.setStatusMessage('app.rmva.exportFailed', { message: context.translate('app.rmva.exportDropped', { fields: result.droppedFields.join(', ') }) });
    else context.setStatusMessage('app.rmva.exported', { maps: prepared.maps.length });
    return { modal: { component: markRaw(FidelityReport), props: { result } } };
  } catch (error: unknown) {
    context.setStatusMessage('app.rmva.exportFailed', { message: error instanceof Error ? error.message : String(error) });
  }
};

export function createRmvaCommandHandlers(): Map<string, CommandHandler> {
  return new Map([
    ['exportRmvaProjectCommand', exportRmvaProjectCommand]
  ]);
}
