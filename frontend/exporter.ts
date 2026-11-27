import { invoke } from '@tauri-apps/api/core';
import { dumpRvdata2Batch } from './templateBridge';
import type { NativeAuthority } from '@core/agent/orchestration/nativeAuthority';
import type { DatabaseDocument } from '@core/database/models';
import { patchComplexFields } from './database/dbComplexExport';
import { patchTableGraph } from './database/dbTableExport';
import type { ImportedRmvaMap } from './importer';
import { RMVA_DATABASE_FILES } from './importer';
import { buildMapGraph, MAPPED_MAP_IVARS } from './mapExport';
import {
  buildMapInfosGraph,
  MAP_INFOS_PATH,
  MAPPED_MAP_INFO_IVARS,
  type ImportedRmvaMapInfos
} from './mapInfos';
import { mapRmvaTable, type RmvaTableId } from './mapper';
import {
  verifyExportedFiles,
  type FidelityResult,
  type VerificationTarget
} from './verifier';

export type { FidelityResult } from './verifier';

export interface RmvaExportAuthority {
  readonly authority: NativeAuthority;
  readonly projectRoot: string;
}

export type RmvaDatabaseExportInput = {
  readonly sourceDir: string;
  readonly rawTables: ReadonlyMap<string, unknown>;
  readonly rows: DatabaseDocument;
  readonly preAppliedFields?: readonly string[];
  readonly extraGraphs?: Readonly<Record<string, unknown>>;
};

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/$/, '');
}

function mapFieldPath(fileName: string, ivar: string): string {
  return `${fileName}.RPG::Map.${ivar}`;
}

function mapInfoFieldPath(mapId: string, ivar: string): string {
  return `MapInfos.rvdata2[${mapId}].RPG::MapInfo.${ivar}`;
}

function databaseFieldPath(tableId: RmvaTableId, rowId: string, field: string): string {
  return `${tableId}.${rowId}.${field}`;
}

function changedDatabaseFields(
  tableId: RmvaTableId,
  beforeGraph: unknown,
  afterGraph: unknown
): string[] {
  const beforeRows = mapRmvaTable(tableId, beforeGraph).rows;
  const afterRows = mapRmvaTable(tableId, afterGraph).rows;
  return Object.entries(afterRows).flatMap(([rowId, row]) =>
    Object.entries(row).flatMap(([field, value]) =>
      JSON.stringify(beforeRows[rowId]?.[field]) === JSON.stringify(value)
        ? []
        : [databaseFieldPath(tableId, rowId, field)]
    )
  );
}

/** Export translated maps and database tables, then verify every file on disk. */
export async function exportRmvaProject(
  importedMaps: readonly ImportedRmvaMap[],
  mapInfos: ImportedRmvaMapInfos,
  outputDir: string,
  database: RmvaDatabaseExportInput,
  scope?: RmvaExportAuthority
): Promise<FidelityResult> {
  const dir = normalizePath(outputDir);
  const sourceDir = normalizePath(database.sourceDir);
  const targets: VerificationTarget[] = [];
  const databaseMappedFields = [...(database.preAppliedFields ?? [])];
  const databaseOpaqueFields: string[] = [];
  const droppedFields: string[] = [];
  const unsupportedFields: string[] = [];
  const files: { readonly path: string; readonly jsonGraph: unknown }[] = [];

  for (const map of importedMaps) {
    const outputPath = `${dir}/Data/${map.fileName}`;
    files.push({ path: outputPath, jsonGraph: buildMapGraph(map.imported) });
    targets.push({
      sourcePath: map.sourcePath,
      sourceGraph: buildMapGraph(map.imported),
      outputPath,
      kind: 'map'
    });
  }

  const mapInfosOutputPath = `${dir}/${MAP_INFOS_PATH}`;
  files.push({ path: mapInfosOutputPath, jsonGraph: buildMapInfosGraph(mapInfos.entries) });
  targets.push({
    sourcePath: mapInfos.sourcePath,
    sourceGraph: mapInfos.source,
    outputPath: mapInfosOutputPath,
    kind: 'mapInfos'
  });

  for (const file of RMVA_DATABASE_FILES) {
    const tableGraph = database.rawTables.get(file.tableId);
    if (tableGraph === undefined) {
      unsupportedFields.push(file.path);
      continue;
    }

    const beforeGraph = structuredClone(tableGraph);
    const rows = database.rows[file.tableId] as Record<string, Record<string, unknown>> | undefined;
    patchTableGraph(file.tableId, tableGraph, rows);
    const complex = patchComplexFields(file.tableId, tableGraph, rows);
    droppedFields.push(...complex.blockers);

    const intendedGraph = structuredClone(tableGraph);
    databaseMappedFields.push(...changedDatabaseFields(file.tableId, beforeGraph, intendedGraph));
    databaseOpaqueFields.push(...mapRmvaTable(file.tableId, intendedGraph).unmapped);

    const outputPath = `${dir}/${file.path}`;
    files.push({ path: outputPath, jsonGraph: intendedGraph });
    targets.push({
      sourcePath: `${sourceDir}/${file.path}`,
      sourceGraph: intendedGraph,
      outputPath,
      kind: 'database'
    });
  }

  for (const [fileName, graph] of Object.entries(database.extraGraphs ?? {})) {
    if (!/^[^/\\]+\.rvdata2$/.test(fileName)) throw new Error(`Invalid RMVA export filename ${fileName}`);
    const outputPath = `${dir}/Data/${fileName}`;
    files.push({ path: outputPath, jsonGraph: graph });
    targets.push({ sourcePath: `${sourceDir}/Data/${fileName}`, sourceGraph: graph, outputPath, kind: 'database' });
  }

  if (scope) {
    await invoke('agent_scoped_export', {
      authority: scope.authority,
      request: {
        projectRoot: scope.projectRoot,
        nativeSourceRoot: sourceDir,
        outputRoot: dir,
        templateId: 'rmva',
        method: 'dump_rvdata2_serialize',
        files: files.map(({ path, jsonGraph }) => ({ path, payload: { jsonGraph } }))
      }
    });
  } else {
    await dumpRvdata2Batch(files, dir);
  }

  return verifyExportedFiles(
    targets,
    {
      mappedFields: importedMaps.flatMap((map) =>
        MAPPED_MAP_IVARS.map((ivar) => mapFieldPath(map.fileName, ivar))
      ).concat(Object.entries(mapInfos.entries).flatMap(([mapId]) =>
        MAPPED_MAP_INFO_IVARS.map((ivar) => mapInfoFieldPath(mapId, ivar))
      )).concat(databaseMappedFields),
      preservedOpaqueFields: importedMaps.flatMap((map) =>
        Object.keys(map.imported._rmvaOpaque).map((ivar) => mapFieldPath(map.fileName, ivar))
      ).concat(Object.entries(mapInfos.entries).flatMap(([mapId, mapInfo]) =>
        Object.keys(mapInfo._rmvaOpaque).map((ivar) => mapInfoFieldPath(mapId, ivar))
      )).concat(databaseOpaqueFields),
      droppedFields,
      unsupportedFields
    },
    targets.length + unsupportedFields.length
  );
}
