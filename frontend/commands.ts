import { markRaw } from 'vue';
import { mkdir, readDir } from '@tauri-apps/plugin-fs';
import { useProjectStore } from '@core/store/useProjectStore';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { openDirectoryDialog, confirmAction } from '@core/services/dialogSystem';
import { saveProjectJson } from '@core/services/fsSystem';
import { getEventService } from '@core/services/EventFileService';
import { normalizePath, joinPaths } from '@core/utils/path';
import { writeRmConf } from './rmConf';
import type { CommandHandler, CommandResult } from '@core/plugins/types';
import { importRmvaProject, importRmvaMaps, toStoreMaps, type ImportedRmvaMap } from './importer';
import { exportRmvaProject } from './exporter';
import type { ImportedRmvaMapInfos } from './mapInfos';
import {
  buildAllEventDocuments,
  buildMapEventDocuments,
  applyEventDocument
} from './database/eventPersistence';
import {
  buildCommonEventGraphDocuments,
  applyCommonEventGraphDocument
} from './database/commonEventExport';
import { copyRmvaTilesetImages } from './tilesetAssets';
import { resolveRtpPath } from './rtpResolver';
import FidelityReport from './components/FidelityReport.vue';

let importedRmvaMaps: ImportedRmvaMap[] = [];
let importedRmvaMapInfos: ImportedRmvaMapInfos | null = null;
let importedRmvaSourcePath = '';
let importedCommonEventsGraph: unknown = null;
let importedRawTables = new Map<string, unknown>();

export const importRmvaProjectCommand: CommandHandler = async (context) => {
  const store = useProjectStore();
  const dir = await openDirectoryDialog(context.translate('app.rmva.selectProjectDir'));
  if (!dir) {
    context.setStatusMessage('app.rmva.importCancelled');
    return;
  }

  const projectPath = typeof dir === 'string' ? dir : dir[0];
  context.setStatusMessage('app.rmva.importing');

  try {
    const dbResult = await importRmvaProject(projectPath);
    if (!dbResult.ok) {
      const message = dbResult.violations.map((violation) => violation.message).join('; ');
      context.setStatusMessage('app.rmva.importFailed', { message });
      return;
    }

    const dataDir = normalizePath(joinPaths(projectPath, 'Data'));
    const dataEntries = await readDir(dataDir);
    const mapFileNames = dataEntries
      .filter((entry) => entry.isFile && typeof entry.name === 'string')
      .map((entry) => entry.name as string);
    const mapResult = await importRmvaMaps(projectPath, mapFileNames);

    const dbStore = useDatabaseStore();
    dbStore.applyPatch(dbResult.proposal.patch);
    store.loadImportedMaps(toStoreMaps(mapResult.maps, store.project.assetConfig.globalTileSize));
    importedRmvaMaps = mapResult.maps;
    importedRmvaMapInfos = dbResult.mapInfos;
    importedRmvaSourcePath = normalizePath(projectPath);
    importedCommonEventsGraph =
      dbResult.rawTables.find((table) => table.tableId === 'common_events')?.raw ?? null;
    const rawTableMap = new Map<string, unknown>();
    for (const table of dbResult.rawTables) {
      rawTableMap.set(table.tableId, table.raw);
    }
    importedRawTables = rawTableMap;

    if (store.project.projectPath) {
      await dbStore.saveDatabase(store.project.projectPath);
    }

    const storeMaps = toStoreMaps(mapResult.maps, store.project.assetConfig.globalTileSize);
    const mapsDir = store.project.assetConfig.dataDir;
    if (mapsDir) {
      await mkdir(normalizePath(mapsDir), { recursive: true });
      for (const [mapId, mapData] of Object.entries(storeMaps)) {
        const mapPath = normalizePath(joinPaths(mapsDir, `${mapId}.map.json`));
        await saveProjectJson(mapPath, JSON.stringify(mapData, null, 2));
      }
    }

    try {
      const eventService = getEventService();
      await eventService.initialize();
      const eventDocs = buildAllEventDocuments(mapResult.maps);
      for (const doc of eventDocs) {
        await eventService.saveEventData(doc.eventId, doc.definition);
      }
      const commonDocs = buildCommonEventGraphDocuments(importedCommonEventsGraph);
      for (const doc of commonDocs) {
        await eventService.saveEventData(doc.eventId, doc.definition);
      }
      console.log(
        `[App] RMVA import: ${eventDocs.length} event pages + ${commonDocs.length} common events -> flowchart documents`
      );
    } catch (eventError: unknown) {
      console.error('[App] RMVA event-flow import failed:', eventError);
    }

    const resolvedRtp = await resolveRtpPath(projectPath);
    if (resolvedRtp) {
      store.setRtpPath(resolvedRtp);
      if (store.project.projectPath) {
        await writeRmConf(store.project.projectPath, { rtpPath: resolvedRtp });
      }
    }

    let tilesetImagesCopied = 0;
    if (store.project.assetConfig.tilesetsDir) {
      const copyResult = await copyRmvaTilesetImages(
        projectPath,
        store.project.assetConfig.tilesetsDir
      );
      tilesetImagesCopied = copyResult.copied;
    }

    store.bumpResourceVersion();
    console.log(
      `[App] RMVA import: ${mapResult.maps.length} maps, ${dbResult.report.mapped} table rows, ${tilesetImagesCopied} embedded tileset images, RTP=${resolvedRtp ?? 'none'}`
    );
    context.setStatusMessage('app.rmva.imported', {
      maps: mapResult.maps.length,
      tables: dbResult.report.mapped
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    context.setStatusMessage('app.rmva.importFailed', { message });
    console.error('[App] RMVA import failed:', error);
  }
};

export const exportRmvaProjectCommand: CommandHandler = async (context): Promise<CommandResult | void> => {
  if (importedRmvaMaps.length === 0) {
    context.setStatusMessage('app.rmva.exportFailed', {
      message: context.translate('app.rmva.exportNothing')
    });
    return;
  }

  const dir = await openDirectoryDialog(context.translate('app.rmva.selectOutputDir'));
  if (!dir) {
    context.setStatusMessage('app.rmva.exportCancelled');
    return;
  }

  const outputDir = typeof dir === 'string' ? dir : dir[0];
  const normalizedOutputDir = normalizePath(outputDir);
  if (normalizedOutputDir.toLocaleLowerCase() === importedRmvaSourcePath.toLocaleLowerCase()) {
    const confirmed = await confirmAction(
      context.translate('app.rmva.confirmInPlace', { path: normalizedOutputDir }),
      context.translate('app.rmva.exportTitle')
    );
    if (!confirmed) {
      context.setStatusMessage('app.rmva.exportCancelled');
      return;
    }
  }
  context.setStatusMessage('app.rmva.exporting');

  const commonEventAppliedFields: string[] = [];
  try {
    try {
      const eventService = getEventService();
      for (const map of importedRmvaMaps) {
        const docs = buildMapEventDocuments(map);
        for (const doc of docs) {
          const stored = await eventService.loadEventData(doc.eventId);
          if (stored) {
            applyEventDocument(map, { ...doc, definition: stored });
          }
        }
      }
      const commonEventsGraph = importedCommonEventsGraph;
      if (commonEventsGraph !== null) {
        const dbStore = useDatabaseStore();
        const commonRows = dbStore.database.common_events as Record<string, Record<string, unknown>> | undefined;
        const graphDocs = buildCommonEventGraphDocuments(commonEventsGraph);
        for (const doc of graphDocs) {
          const stored = await eventService.loadEventData(doc.eventId);
          const definition = stored ?? doc.definition;
          const row = commonRows?.[doc.rowId];
          const fields = row
            ? {
                name: typeof row.name === 'string' ? row.name : undefined,
                trigger: typeof row.trigger === 'number' ? row.trigger : undefined,
                switchId: typeof row.switchId === 'number' ? row.switchId : undefined
              }
            : undefined;
          applyCommonEventGraphDocument(doc.rowGraph, definition, fields);
          commonEventAppliedFields.push(`common_events.${doc.rowId}.list`);
          if (fields?.name !== undefined) commonEventAppliedFields.push(`common_events.${doc.rowId}.name`);
          if (fields?.trigger !== undefined) commonEventAppliedFields.push(`common_events.${doc.rowId}.trigger`);
          if (fields?.switchId !== undefined) commonEventAppliedFields.push(`common_events.${doc.rowId}.switchId`);
        }
      }
    } catch (eventError: unknown) {
      console.error('[App] RMVA event-flow export failed:', eventError);
    }

    const mapInfos = importedRmvaMapInfos;
    if (mapInfos === null) throw new Error('RMVA MapInfos data was not imported');
    const dbStore = useDatabaseStore();
    const result = await exportRmvaProject(importedRmvaMaps, mapInfos, outputDir, {
      sourceDir: importedRmvaSourcePath,
      rawTables: importedRawTables,
      rows: dbStore.database,
      preAppliedFields: commonEventAppliedFields
    });
    if (!result.roundTripEqual) {
      context.setStatusMessage('app.rmva.exportFailed', {
        message: context.translate('app.rmva.exportDropped', { fields: result.droppedFields.join(', ') })
      });
    } else {
      const mapsWritten = result.fileResults.filter((file) => file.kind === 'map' && file.written).length;
      context.setStatusMessage('app.rmva.exported', { maps: mapsWritten });
    }
    return {
      modal: {
        component: markRaw(FidelityReport),
        props: { result }
      }
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    context.setStatusMessage('app.rmva.exportFailed', { message });
    console.error('[App] RMVA export failed:', error);
  }
};

export function createRmvaCommandHandlers(): Map<string, CommandHandler> {
  return new Map([
    ['importRmvaProjectCommand', importRmvaProjectCommand],
    ['exportRmvaProjectCommand', exportRmvaProjectCommand]
  ]);
}
