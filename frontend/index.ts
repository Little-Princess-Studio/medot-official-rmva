import manifestJson from './manifest.json';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { registerProjectOpenHook } from '@core/plugins/core/projectHooks';
import { useProjectStore } from '@core/store/useProjectStore';
import { normalizePath } from '@core/utils/path';
import { readRmConf } from './readRmConf';
import { createRmvaEditorComponents } from './editorSurfaces';
import { ensureRmvaDatabaseWidgetsRegistered } from './database/registerRmvaWidgets';
import { ensureRmvaEventNodesRegistered, rmvaNodeDefinitions } from './nodes/registerRmvaNodes';
import { createRmvaCommandHandlers } from './commands';
import type { PluginManifest } from '@core/plugins/types';
import { scaffoldRmva, scaffoldRmvaGodot } from './scaffold';
import { rmvaAssetLandingProvider } from './assetLanding';
import { insertWalkingWorkflow } from './templateCanvasWorkflows';
import { applyRmvaMapOrganization, readRmvaState, registerRmvaProjectWorkflow } from './projectWorkflow';
import { importMapInfosGraph } from './mapInfos';

export { importRmvaFiles, importRmvaProject, RMVA_DATABASE_FILES } from './importer';
export { mapRmvaDatabase, mapRmvaTable, RMVA_TABLE_IDS } from './mapper';
export { exportEventCommands, importEventCommands } from './eventCommands';
export type { JsonGraph, RmvaEventCommand } from './eventCommands';
export {
  commandListToFlow,
  flowToCommandList,
  commandListToEventDefinition,
  eventDefinitionToCommandList,
  mapEventPageId,
  commonEventId
} from './database/eventConvert';
export { rmvaSchemas } from './schemas/schemas';
export { RmvaMapEditor, RmvaMapEventEditor, RmvaCreationOptions, RmvaGodotCreationOptions } from './editorSurfaces';
export { scaffoldRmva, scaffoldRmvaGodot };
export { rmvaAssetLandingProvider } from './assetLanding';
export { insertWalkingWorkflow } from './templateCanvasWorkflows';
export { registerRmvaProjectWorkflow };

export const manifest = manifestJson as PluginManifest;

export function registerRmvaSupportPlugin(): boolean | Promise<boolean> {
  ensureRmvaDatabaseWidgetsRegistered();
  ensureRmvaEventNodesRegistered('rmva-support');
  registerRmvaProjectWorkflow();
  // RMVA projects reference read-only RTP graphics stored OUTSIDE the project,
  // so resolve that path on open for the tileset/material loaders to scan.
  registerProjectOpenHook('rmva-support', async ({ projectPath, templateId }) => {
    if (templateId !== 'rmva') {
      return;
    }
    const rmConf = await readRmConf(projectPath);
    if (rmConf?.rtpPath) {
      useProjectStore().setRtpPath(normalizePath(rmConf.rtpPath));
    }
    const { state } = await readRmvaState(projectPath);
    const store = useProjectStore();
    applyRmvaMapOrganization(store.project, importMapInfosGraph(state.graphs['MapInfos.rvdata2']).entries, state.mapIds);
    store.bumpResourceVersion();
  });
  // Merge the rmva event-flow node definitions (derived from each node factory's
  // metadata — single source of truth) into the manifest so the native
  // EventLogicEditor maps `rmva.command` to PluginNodeHost and the palette lists it.
  const runtimeManifest: PluginManifest = {
    ...manifest,
    nodes: rmvaNodeDefinitions()
  };
  return pluginRegistry.register(
    runtimeManifest,
    createRmvaEditorComponents(),
    new Map(),
    '',
    createRmvaCommandHandlers(),
    new Map([['scaffoldRmva', scaffoldRmva]]),
    new Map([['rmvaAssetLandingProvider', rmvaAssetLandingProvider]]),
    new Map([['insertWalkingWorkflow', insertWalkingWorkflow]]),
    new Map([['scaffoldRmvaGodot', scaffoldRmvaGodot]])
  );
}

export default registerRmvaSupportPlugin;
