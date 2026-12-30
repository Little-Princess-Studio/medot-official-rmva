import manifestJson from './manifest.json';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { registerProjectOpenHook } from '@core/plugins/core/projectHooks';
import { useProjectStore } from '@core/store/useProjectStore';
import { isWindows, joinPaths } from '@core/utils/path';
import { readRmConf } from './readRmConf';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import { resolveProjectRtpPath } from './rtpResolver';
import { createRmvaEditorComponents, RGSS_STAGE_SYNC_CARD_COMPONENT } from './editorSurfaces';
import { exportRubyStageConstants } from './stage/exportRubyStageConstants';
import { ensureRmvaDatabaseWidgetsRegistered } from './database/registerRmvaWidgets';
import { ensureRmvaEventNodesRegistered, rmvaNodeDefinitions } from './nodes/registerRmvaNodes';
import { createRmvaCommandHandlers } from './commands';
import type { PluginManifest } from '@core/plugins/types';
import { scaffoldRmva, scaffoldRmvaGodot } from './scaffold';
import { rmvaAssetLandingProvider } from './assetLanding';
import { insertWalkingWorkflow } from './templateCanvasWorkflows';
import { insertCanonicalWalkingWorkflow, evaluateWalkSheetGates, WALK_SHEET_CANONICAL_DEFAULTS, WALKING_CANONICAL_DOC } from './workflows/rmvaWalkSheetNode';
import { insertRmvaH3WalkingE2EWorkflow, RMVA_H3_E2E_WORKFLOW_ID, RMVA_H3_E2E_DEFAULTS, RMVA_H3_E2E_DEFAULT_PROMPTS } from './workflows/rmvaH3WalkingE2E';
import { insertTilemapWorkflow } from '@medot/asset-workflows/tilemap';
import { insertInteriorSceneLayeringWorkflow, insertOutdoorSceneLayeringWorkflow } from '@medot/asset-workflows/scene-layering';
import { applyRmvaMapOrganization, readRmvaState, registerRmvaProjectWorkflow } from './projectWorkflow';
import { importMapInfosGraph } from './mapInfos';
import { rmvaSchemas } from './schemas/schemas';
import { registerRmvaAgentTools } from './agentTools';
import { registerRmvaVerificationRunners } from './verificationRunner';
import { registerRmvaMapResizeOwner } from './mapResizeOwner';
import { registerTemplateDatabaseSeed } from '@core/plugins/core/templateDatabaseSeeds';
import { seedRmvaDatabaseRow } from './database/databaseRowSeed';

export function registerRmvaRuntime(): void {
  registerRmvaProjectWorkflow();
  registerRmvaMapResizeOwner();
  registerTemplateDatabaseSeed('rmva-support', 'rmva', seedRmvaDatabaseRow);
  registerRmvaAgentTools();
  registerRmvaVerificationRunners();
}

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
export { RmvaMapEditor, RmvaMapEventEditor, RmvaCreationOptions, RmvaGodotCreationOptions, RgssStageSyncCard } from './editorSurfaces';
export { exportRubyStageConstants };
export { scaffoldRmva, scaffoldRmvaGodot };
export { rmvaAssetLandingProvider } from './assetLanding';
export { insertWalkingWorkflow } from './templateCanvasWorkflows';
export { insertCanonicalWalkingWorkflow, evaluateWalkSheetGates, WALK_SHEET_CANONICAL_DEFAULTS, WALKING_CANONICAL_DOC };
export { insertRmvaH3WalkingE2EWorkflow, RMVA_H3_E2E_WORKFLOW_ID, RMVA_H3_E2E_DEFAULTS, RMVA_H3_E2E_DEFAULT_PROMPTS };
export { insertTilemapWorkflow } from '@medot/asset-workflows/tilemap';
export { insertInteriorSceneLayeringWorkflow, insertOutdoorSceneLayeringWorkflow };
export { registerRmvaProjectWorkflow };

const RMVA_STAGE_EXTENSIONS = [
  {
    id: 'rmva.cutscene-stage',
    label: 'RMVA Cutscene Stage',
    templateIds: ['rmva'],
    overlays: [
      { id: 'rmva.tile-grid-32', label: '32x32 Tile Grid', defaultEnabled: true },
      { id: 'rmva.dialogue-safe-zone', label: '4-Line Dialogue Safe Zone', defaultEnabled: true }
    ],
    trackTypes: [
      { id: 'rmva.dialogue', label: 'Dialogue Beat', colorToken: '--medot-purple' },
      { id: 'rmva.audio', label: 'Audio (SE/BGS/BGM/ME)', colorToken: '--medot-status-success' }
    ],
    inspectorCards: [
      { id: 'rmva.rgss-sync', label: 'RGSS3 Script Sync', component: RGSS_STAGE_SYNC_CARD_COMPONENT, order: 10 }
    ],
    adapters: [
      { id: 'rmva.export-ruby-const', label: 'Export Ruby Stage Constants', handler: 'exportRubyStageConstants' }
    ]
  }
];

export const manifest: PluginManifest = {
  ...manifestJson as PluginManifest,
  contributes: {
    ...(manifestJson as PluginManifest).contributes,
    schemas: [{ id: 'rmva-database', displayName: 'RMVA Database', icon: 'database', tables: rmvaSchemas }],
    stageExtensions: RMVA_STAGE_EXTENSIONS
  } as PluginManifest['contributes']
};

export function resolveRmvaProjectTemplates(windowsHost: boolean = isWindows()): NonNullable<NonNullable<PluginManifest['contributes']>['projectTemplates']> {
  const templates = manifest.contributes?.projectTemplates ?? [];
  if (windowsHost) {
    return templates;
  }
  return templates.map((template) => {
    if (template.id !== 'rmva' || !template.creationSources) {
      return template;
    }
    return {
      ...template,
      creationSources: template.creationSources.filter((source) => source.id !== 'new')
    };
  });
}

export async function registerRmvaSupportPlugin(): Promise<boolean> {
  ensureRmvaDatabaseWidgetsRegistered();
  ensureRmvaEventNodesRegistered('rmva-support');
  // RMVA projects reference read-only RTP graphics stored OUTSIDE the project,
  // so resolve that path on open for the tileset/material loaders to scan.
  registerProjectOpenHook('rmva-support', async ({ projectPath, templateId }) => {
    if (templateId !== 'rmva') {
      return;
    }
    const rmConf = await readRmConf(projectPath);
    const store = useProjectStore();
    const root = await resolveRmvaProjectRoot(projectPath);
    store.setRtpPath(await resolveProjectRtpPath(root, rmConf?.rtpPath ?? store.project.rtpPath ?? ''));
    store.setAssetConfig('materialRoots', [
      { path: joinPaths(root, 'Graphics'), name: 'Graphics' },
      { path: joinPaths(root, 'Audio'), name: 'Audio' },
      ...(store.project.rtpPath ? [
        { path: joinPaths(store.project.rtpPath, 'Graphics'), name: 'RTP Graphics', readOnly: true },
        { path: joinPaths(store.project.rtpPath, 'Audio'), name: 'RTP Audio', readOnly: true }
      ] : [])
    ]);
    const { state } = await readRmvaState(projectPath);
    applyRmvaMapOrganization(store.project, importMapInfosGraph(state.graphs['MapInfos.rvdata2']).entries, state.mapIds);
    store.bumpResourceVersion();
  });
  // Merge the rmva event-flow node definitions (derived from each node factory's
  // metadata — single source of truth) into the manifest so the native
  // EventLogicEditor maps `rmva.command` to PluginNodeHost and the palette lists it.
  const runtimeManifest: PluginManifest = {
    ...manifest,
    contributes: {
      ...manifest.contributes,
      projectTemplates: resolveRmvaProjectTemplates(),
      schemas: [{ id: 'rmva-database', displayName: 'RMVA Database', icon: 'database', tables: rmvaSchemas }]
    },
    nodes: rmvaNodeDefinitions()
  };
  const registered = await pluginRegistry.register(
    runtimeManifest,
    createRmvaEditorComponents(),
    new Map(),
    '',
    createRmvaCommandHandlers(),
    new Map([['scaffoldRmva', scaffoldRmva]]),
    new Map([['rmvaAssetLandingProvider', rmvaAssetLandingProvider]]),
    new Map([
      ['insertWalkingWorkflow', insertWalkingWorkflow],
      ['insertCanonicalWalkingWorkflow', insertCanonicalWalkingWorkflow],
      ['insertRmvaH3WalkingE2EWorkflow', insertRmvaH3WalkingE2EWorkflow],
      ['insertTilemapWorkflow', insertTilemapWorkflow],
      ['insertOutdoorSceneLayeringWorkflow', insertOutdoorSceneLayeringWorkflow],
      ['insertInteriorSceneLayeringWorkflow', insertInteriorSceneLayeringWorkflow]
    ]),
    new Map([['scaffoldRmvaGodot', scaffoldRmvaGodot]])
  );
  if (registered) registerRmvaRuntime();
  return registered;
}

export default registerRmvaSupportPlugin;
