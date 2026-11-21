import { markRaw } from 'vue';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { openDirectoryDialog } from '@core/services/dialogSystem';
import { getProjectEventService } from '@core/services/EventFileService';
import type { ProjectSaveContext } from '@core/plugins/core/projectHooks';
import type { CommandHandler, CommandResult } from '@core/plugins/types';
import { exportRmvaProject, type FidelityResult, type RmvaExportAuthority } from './exporter';
import { RMVA_DATABASE_FILES } from './importer';
import { importMapInfosGraph, MAP_INFOS_PATH } from './mapInfos';
import { prepareRmvaProject, type PreparedRmvaProject } from './projectWorkflow';
import FidelityReport from './components/FidelityReport.vue';

/** Freeze the synchronous stores before collecting persisted events and their draft overlay. */
export async function collectRmvaExportSnapshot(assertCurrent: () => void = () => {}): Promise<{
  snapshot: ProjectSaveContext;
  assertUnchanged: () => void;
}> {
  assertCurrent();
  const store = useProjectStore();
  const live = store.project;
  const projectStamp = JSON.stringify(live);
  const project: ProjectSaveContext['project'] = JSON.parse(projectStamp);
  const db = useDatabaseStore();
  const databaseEntries = db.collectDatabaseEntries(project.projectPath);
  const eventOwner = getProjectEventService(project.projectPath, project.templateId);
  const draftStamp = eventOwner.getPendingRevision();
  const assertUnchanged = (): void => {
    assertCurrent();
    if (store.project !== live || JSON.stringify(live) !== projectStamp
      || JSON.stringify(db.collectDatabaseEntries(project.projectPath)) !== JSON.stringify(databaseEntries)
      || eventOwner.getPendingRevision() !== draftStamp) {
      throw new Error('RMVA project changed while collecting export inputs. Run preflight again.');
    }
  };
  const eventEntries = await eventOwner.collectSerializedEntries();
  assertUnchanged();
  return { snapshot: { project, databaseEntries, eventEntries }, assertUnchanged };
}

/** Execute the prepared UI export without a dialog or a second read of live editor state. */
export function exportPreparedRmvaProject(prepared: PreparedRmvaProject, outputDir: string, scope?: RmvaExportAuthority): Promise<FidelityResult> {
  const normalize = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  if (normalize(outputDir) === normalize(prepared.nativeRoot)) {
    throw new Error('Use Save to update RMProject atomically, or choose another folder to export.');
  }
  return exportRmvaProject(prepared.maps, importMapInfosGraph(prepared.state.graphs['MapInfos.rvdata2'],
    `${prepared.nativeRoot.replace(/\\/g, '/')}/${MAP_INFOS_PATH}`), outputDir, {
    sourceDir: prepared.nativeRoot,
    rawTables: new Map(RMVA_DATABASE_FILES.map((file) => [file.tableId, prepared.state.graphs[file.path.slice(5)]])),
    rows: prepared.database,
    ...(prepared.state.graphs['Scripts.rvdata2'] ? { extraGraphs: { 'Scripts.rvdata2': prepared.state.graphs['Scripts.rvdata2'] } } : {})
  }, scope);
}

/** Export consumes this project's persisted baseline and its current editor snapshot. */
export const exportRmvaProjectCommand: CommandHandler = async (context): Promise<CommandResult | void> => {
  const dir = await openDirectoryDialog(context.translate('app.rmva.selectOutputDir'));
  if (!dir) { context.setStatusMessage('app.rmva.exportCancelled'); return; }
  context.setStatusMessage('app.rmva.exporting');
  try {
    const { snapshot, assertUnchanged } = await collectRmvaExportSnapshot();
    const prepared = await prepareRmvaProject(snapshot);
    const output = typeof dir === 'string' ? dir : dir[0];
    assertUnchanged();
    const result = await exportPreparedRmvaProject(prepared, output);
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
