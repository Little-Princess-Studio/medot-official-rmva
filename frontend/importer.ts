import { parseRvdata2 } from './templateBridge';
import { validateIntegrity, type IntegrityViolation } from '@core/database/integrity';
import type { DatabaseDocument } from '@core/database/models';
import type { RmvaImportProposal } from './importProposal';
import type { PatchOperation } from '@core/store/useDatabaseStore';
import type { MapEvent, RenderLayer } from '@core/store/useProjectStore';
import { rmvaSchemas } from './schemas/schemas';
import { mapRmvaDatabase, type RmvaRawTable, type RmvaTableId } from './mapper';
import { importRmvaMap, type ImportedMap, type JsonGraph } from './mapImport';
import { importEventCommands, type RmvaEventCommand, type JsonGraph as EventJsonGraph } from './eventCommands';
import { importRmvaMapInfos, type ImportedRmvaMapInfos } from './mapInfos';

export interface RmvaDataFile {
  tableId: RmvaTableId;
  path: string;
}

export interface RmvaImportReport {
  mapped: number;
  unmapped: string[];
  violations: IntegrityViolation[];
}

export type RmvaImportResult =
  | { ok: true; report: RmvaImportReport; database: DatabaseDocument; proposal: RmvaImportProposal; rawTables: RmvaRawTable[] }
  | { ok: false; report: RmvaImportReport; database: DatabaseDocument; violations: IntegrityViolation[] };

export type RmvaProjectImportResult = RmvaImportResult & {
  mapInfos: ImportedRmvaMapInfos;
};

export const RMVA_DATABASE_FILES: RmvaDataFile[] = [
  { tableId: 'actors', path: 'Data/Actors.rvdata2' },
  { tableId: 'classes', path: 'Data/Classes.rvdata2' },
  { tableId: 'skills', path: 'Data/Skills.rvdata2' },
  { tableId: 'items', path: 'Data/Items.rvdata2' },
  { tableId: 'weapons', path: 'Data/Weapons.rvdata2' },
  { tableId: 'armors', path: 'Data/Armors.rvdata2' },
  { tableId: 'enemies', path: 'Data/Enemies.rvdata2' },
  { tableId: 'troops', path: 'Data/Troops.rvdata2' },
  { tableId: 'states', path: 'Data/States.rvdata2' },
  { tableId: 'animations', path: 'Data/Animations.rvdata2' },
  { tableId: 'tilesets', path: 'Data/Tilesets.rvdata2' },
  { tableId: 'common_events', path: 'Data/CommonEvents.rvdata2' },
  { tableId: 'system', path: 'Data/System.rvdata2' }
];

function joinPath(left: string, right: string): string {
  if (left.length === 0) return right;

  const normalizedLeft = left.replace(/[\\/]+$/, '');
  const normalizedRight = right.replace(/^[\\/]+/, '');
  return `${normalizedLeft}/${normalizedRight}`;
}

function withBasePath(files: RmvaDataFile[], basePath: string): RmvaDataFile[] {
  if (basePath.length === 0) return files;

  return files.map((file) => ({
    ...file,
    path: joinPath(basePath, file.path)
  }));
}

async function parseDataFile(file: RmvaDataFile): Promise<RmvaRawTable> {
  const raw = await parseRvdata2(file.path);
  return {
    tableId: file.tableId,
    raw
  };
}

function getDocumentTable(db: DatabaseDocument, tableId: string): Record<string, unknown> {
  const table = db[tableId];
  if (table && typeof table === 'object' && !Array.isArray(table)) {
    return table as Record<string, unknown>;
  }

  return {};
}

function buildPatch(db: DatabaseDocument): PatchOperation[] {
  const patch: PatchOperation[] = [];

  for (const schema of rmvaSchemas) {
    const table = getDocumentTable(db, schema.id);

    for (const [id, row] of Object.entries(table)) {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        patch.push({
          op: 'set',
          table: schema.id,
          id,
          value: row as Record<string, unknown>
        });
      }
    }
  }

  return patch;
}

function buildProposal(db: DatabaseDocument, integrityReport: RmvaImportProposal['integrityReport']): RmvaImportProposal {
  const patch = buildPatch(db);
  const proposedRows = patch.flatMap((operation) => (operation.value ? [operation.value] : []));

  return {
    tableId: 'rmva-import',
    intent: 'Import RMVA Project',
    proposedRows,
    patch,
    integrityReport
  };
}

export async function importRmvaFiles(files: RmvaDataFile[]): Promise<RmvaImportResult> {
  const rawTables = await Promise.all(files.map((file) => parseDataFile(file)));
  const mapped = mapRmvaDatabase(rawTables);
  const integrityReport = validateIntegrity(mapped.document, rmvaSchemas);
  const report: RmvaImportReport = {
    mapped: mapped.mapped,
    unmapped: mapped.unmapped,
    violations: integrityReport.violations
  };

  if (!integrityReport.ok) {
    return {
      ok: false,
      report,
      database: mapped.document,
      violations: integrityReport.violations
    };
  }

  return {
    ok: true,
    report,
    database: mapped.document,
    proposal: buildProposal(mapped.document, integrityReport),
    rawTables
  };
}

export async function importRmvaProject(projectPath = ''): Promise<RmvaProjectImportResult> {
  const [database, mapInfos] = await Promise.all([
    importRmvaFiles(withBasePath(RMVA_DATABASE_FILES, projectPath)),
    importRmvaMapInfos(projectPath)
  ]);
  return { ...database, mapInfos };
}

// ---------------------------------------------------------------------------
// Map + event import (T22 / T24)
//
// The database import above turns the 13 `Data/*.rvdata2` tables into Medot
// rows. Maps live in their own `Data/MapXXX.rvdata2` files: each is a single
// `RPG::Map` Marshal graph translated by `importRmvaMap` (T22). Every map event
// page carries an `@list` of `RPG::EventCommand`s which `importEventCommands`
// (T24) groups (355/655 script joins, opaque unknown codes) into editable rows.
//
// We retain the original parsed `RPG::Map` graph (`source`) and the per-page
// command lists alongside the translated `ImportedMap` so the exporter (T25)
// can run a semantic fidelity diff against exactly what was read in.
// ---------------------------------------------------------------------------

/** One imported map: the path it came from, the translated Medot view, the
 *  original parsed graph, and per-event-page T24 command lists. */
export interface ImportedRmvaMap {
  mapId: string;
  fileName: string;
  sourcePath: string;
  source: JsonGraph;
  imported: ImportedMap;
  eventPages: RmvaEventCommand[][];
}

export interface RmvaMapImportResult {
  maps: ImportedRmvaMap[];
}

const MAP_FILE_PATTERN = /^Map(\d+)\.rvdata2$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function derefLocal(value: unknown, idMap: Map<number, Record<string, unknown>>): unknown {
  let current = value;
  const seen = new Set<number>();
  while (isRecord(current) && typeof current.__ref === 'number') {
    const targetId = current.__ref;
    if (seen.has(targetId)) return current;
    seen.add(targetId);
    const target = idMap.get(targetId);
    if (target === undefined) return current;
    current = target;
  }
  return current;
}

function buildIdMap(root: unknown): Map<number, Record<string, unknown>> {
  const idMap = new Map<number, Record<string, unknown>>();
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isRecord(node)) continue;
    const id = node.__id;
    if (typeof id === 'number') {
      if (idMap.has(id)) continue;
      idMap.set(id, node);
    }
    if (Array.isArray(node.items)) {
      stack.push(...node.items);
    } else if (Array.isArray(node.entries)) {
      for (const entry of node.entries) {
        if (Array.isArray(entry)) stack.push(entry[0], entry[1]);
      }
    } else if (isRecord(node.ivars)) {
      stack.push(...Object.values(node.ivars));
    }
  }
  return idMap;
}

function arrayItems(value: unknown, idMap: Map<number, Record<string, unknown>>): unknown[] {
  const node = derefLocal(value, idMap);
  if (isRecord(node) && node.__class === 'Array' && Array.isArray(node.items)) return node.items;
  if (Array.isArray(node)) return node;
  return [];
}

/**
 * Extract the T24 command lists for every page of every event in a parsed
 * `RPG::Map` graph. Each `@list` array of `RPG::EventCommand` graphs is handed
 * to `importEventCommands`, so 355/655 script runs collapse and unknown codes
 * round-trip opaquely.
 */
export function extractEventPages(mapGraph: JsonGraph): RmvaEventCommand[][] {
  const idMap = buildIdMap(mapGraph);
  const root = derefLocal(mapGraph, idMap);
  if (!isRecord(root) || !isRecord(root.ivars)) return [];

  const eventsNode = derefLocal(root.ivars['@events'], idMap);
  if (!isRecord(eventsNode) || !Array.isArray(eventsNode.entries)) return [];

  const pages: RmvaEventCommand[][] = [];
  for (const entry of eventsNode.entries) {
    if (!Array.isArray(entry)) continue;
    const eventNode = derefLocal(entry[1], idMap);
    if (!isRecord(eventNode) || !isRecord(eventNode.ivars)) continue;

    for (const rawPage of arrayItems(eventNode.ivars['@pages'], idMap)) {
      const pageNode = derefLocal(rawPage, idMap);
      if (!isRecord(pageNode) || !isRecord(pageNode.ivars)) continue;
      const listGraph = arrayItems(pageNode.ivars['@list'], idMap).map((item) =>
        derefLocal(item, idMap)
      ) as EventJsonGraph[];
      pages.push(importEventCommands(listGraph));
    }
  }

  return pages;
}

function mapIdFromFileName(fileName: string): string {
  const match = MAP_FILE_PATTERN.exec(fileName);
  if (match === null) return fileName.replace(/\.rvdata2$/i, '');
  return String(Number(match[1]));
}

/** Translate a single already-parsed `RPG::Map` graph into an `ImportedRmvaMap`. */
export function importRmvaMapGraph(fileName: string, source: JsonGraph, sourcePath = fileName): ImportedRmvaMap {
  const mapId = mapIdFromFileName(fileName);
  return {
    mapId,
    fileName,
    sourcePath,
    source,
    imported: importRmvaMap(source, undefined, mapId),
    eventPages: extractEventPages(source)
  };
}

/**
 * Parse and translate every `Data/MapXXX.rvdata2` file in an RMVA project.
 *
 * `mapFileNames` is the list of map file basenames (e.g. `['Map001.rvdata2']`),
 * which the caller discovers by listing the project `Data/` directory. Each is
 * parsed via the `parse_rvdata2` native bridge, then run through T22/T24.
 */
export async function importRmvaMaps(projectPath: string, mapFileNames: string[]): Promise<RmvaMapImportResult> {
  const sorted = [...mapFileNames].filter((name) => MAP_FILE_PATTERN.test(name)).sort();
  const maps = await Promise.all(
    sorted.map(async (fileName) => {
      const path = joinPath(joinPath(projectPath, 'Data'), fileName);
      const source = await parseRvdata2<JsonGraph>(path);
      return importRmvaMapGraph(fileName, source, path);
    })
  );

  return { maps };
}

// ---------------------------------------------------------------------------
// Store projection (T25 wiring)
//
// The translated `ImportedMap` is plugin-native: `events` is an array (carrying
// the raw `RPG::Event` graph for the event editor) and there is no per-map
// pixel `tileSize`. The Medot project store wants `events` as an `eventId`-keyed
// dict and a concrete `tileSize`. `toStoreMap` bridges that gap so the map
// editor renders imported maps, while the plugin keeps the richer view for export.
// ---------------------------------------------------------------------------

/** A single map entry in the Medot project store (`GameProject.maps[mapId]`). */
export interface StoreMap {
  width: number;
  height: number;
  tileSize: number;
  tilesetId: number;
  layers: RenderLayer[];
  events: Record<string, MapEvent>;
}

/**
 * Project one translated `ImportedMap` onto the project-store map shape.
 * `tileSize` is injected by the caller (the store's `globalTileSize`) because
 * RMVA maps carry no pixel size. The event array collapses to an `eventId`-keyed
 * dict, dropping the plugin-only `_rmvaEvent` graph (retained on the importer side).
 */
export function toStoreMap(imported: ImportedMap, tileSize: number): StoreMap {
  const events: Record<string, MapEvent> = {};
  for (const event of imported.events) {
    events[event.eventId] = {
      x: event.x,
      y: event.y,
      triggerType: event.triggerType,
      eventId: event.eventId,
      pageCount: event.pageCount,
      pages: event.pages
    };
  }

  return {
    width: imported.width,
    height: imported.height,
    tileSize,
    tilesetId: imported.tilesetId,
    layers: imported.layers,
    events
  };
}

/** Project every imported map onto a `{ [mapId]: StoreMap }` record keyed by `mapId`. */
export function toStoreMaps(maps: ImportedRmvaMap[], tileSize: number): Record<string, StoreMap> {
  const result: Record<string, StoreMap> = {};
  for (const map of maps) {
    result[map.mapId] = toStoreMap(map.imported, tileSize);
  }

  return result;
}
