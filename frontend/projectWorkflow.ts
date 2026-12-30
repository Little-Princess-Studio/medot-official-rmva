import { exists, mkdir, readDir, readFile } from '@tauri-apps/plugin-fs';
import type { GameProject, MapEvent, MapEventPageSummary } from '@core/store/useProjectStore';
import type { EventDefinition } from '@core/types/eventFile';
import type { DatabaseDocument } from '@core/database/models';
import { registerProjectSaveHook, type ProjectSaveContext } from '@core/plugins/core/projectHooks';
import { registerProjectRunProvider, registerProjectScriptProvider, type ProjectRunTarget } from '@core/services/projectRun';
import { prepareRmvaScriptDirectory, packRmvaScriptDirectory, rmvaScriptDirectory, loadRmvaScriptOrder, loadExistingRmvaScriptOrder, listUnregisteredRmvaScripts, saveRmvaScriptOrder, insertRmvaScript, includeRmvaScript } from './scriptWorkspace';
import { safeWriteFile, type SavePlanFile } from '@core/services/persistence';
import { isWindows, joinPaths, normalizePath } from '@core/utils/path';
import { createRmvaSeed, parseRvdata2, serializeRvdata2Bytes } from './templateBridge';
import { RMVA_DATABASE_FILES, importRmvaMapGraph, toStoreMaps, type ImportedRmvaMap } from './importer';
import { mapRmvaDatabase, SCALAR_FIELD_DESCRIPTORS } from './mapper';
import {
  RMVA_MAP_PROPERTIES_KEY,
  applyRmvaMapProperties,
  normalizeRmvaMapProperties,
  readRmvaMapPropertiesFromGraph
} from './mapProperties';
import { buildMapGraph } from './mapExport';
import { buildMapInfosGraph, importMapInfosGraph, type ImportedMapInfo } from './mapInfos';
import { RMVA_MAP_INFO_ORIGIN_KEY, type RmvaAuthoringEvent } from './agentNativeMapDraft';
import { acknowledgeRmvaMapReceipts, captureRmvaMapReceiptSnapshot } from './agentNativeMapReceipts';
import { patchTableGraph } from './database/dbTableExport';
import { patchComplexFields } from './database/dbComplexExport';
import { buildAllEventDocuments, buildMapEventDocuments, applyEventDocument } from './database/eventPersistence';
import { parseMapEventPageId } from './database/eventConvert';
import { newEventPage } from './database/eventPage';
import { buildCommonEventGraphDocuments, applyCommonEventGraphDocument } from './database/commonEventExport';
import { applyCommonCommandDraft, commonCommands, databaseCommandOrigins, isCommandRecord, seedDatabaseCommandDrafts } from './database/eventDatabaseDrafts';
import { hasRmvaDatabaseRowSeed, independentGraph, patchRmvaDatabaseSeedFields, readRmvaDatabaseRowSeed } from './database/databaseRowSeed';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import { resolveRmvaNativeRuntime, stageRmvaNativeRuntime } from './nativeRuntime';
import { scaffoldRmvaGodot } from './scaffold';
import { marshalEqual } from './marshalEqual';
import { allocateEventId } from './eventIdentity';

type Graph = Record<string, unknown>;
export interface RmvaProjectState {
  version: 1;
  graphs: Record<string, Graph>;
  hashes: Record<string, string>;
  mapIds: Record<string, number>;
  eventIds: Record<string, Record<string, number>>;
  eventTemplate: Graph;
  mapTemplate: Graph;
}

const statePath = (root: string): string => joinPaths(root, '.medot', 'rmva', 'state.json');
const mapFile = (id: number): string => `Map${String(id).padStart(3, '0')}.rvdata2`;
const record = (value: unknown): value is Graph => typeof value === 'object' && value !== null && !Array.isArray(value);
const json = (file: SavePlanFile): unknown => JSON.parse(typeof file.contents === 'string' ? file.contents : new TextDecoder().decode(file.contents));
type WorkflowMap = GameProject['maps'][string] & { formatData?: Record<string, unknown> };

/** Map metadata written by the properties panel, or the retained native values. */
function workflowMapProperties(map: WorkflowMap, source: Graph): ReturnType<typeof readRmvaMapPropertiesFromGraph> {
  return normalizeRmvaMapProperties(map.formatData?.[RMVA_MAP_PROPERTIES_KEY]) ?? readRmvaMapPropertiesFromGraph(source);
}

/** Seed the editor document from native values the map editor does not own. */
function seedWorkflowMapProperties(map: WorkflowMap, source: Graph): void {
  map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: readRmvaMapPropertiesFromGraph(source) };
}

/** Keep the editor document in sync with the values written to native data. */
function storeWorkflowMapProperties(map: WorkflowMap, source: Graph): void {
  map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: readRmvaMapPropertiesFromGraph(source) };
}

export async function hashRmvaBytes(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export { independentGraph } from './database/databaseRowSeed';

/** Initialize editor documents from the project's own native copy. */
export async function initializeRmvaProject(project: GameProject, seed?: Record<string, Graph>): Promise<void> {
  const root = project.projectPath;
  const nativeRoot = await resolveRmvaProjectRoot(root);
  const defaults = seed ?? await createRmvaSeed();
  const graphs: Record<string, Graph> = {};
  const hashes: Record<string, string> = {};
  if (seed) {
    for (const [file, graph] of Object.entries(seed)) {
      if (!file.endsWith('.rvdata2')) continue;
      const bytes = await serializeRvdata2Bytes(graph);
      await safeWriteFile(joinPaths(nativeRoot, 'Data', file), bytes, root);
    }
  }
  const entries = await readDir(joinPaths(nativeRoot, 'Data'));
  const required = new Set([...RMVA_DATABASE_FILES.map((file) => file.path.slice(5)), 'MapInfos.rvdata2']);
  const files = entries.filter((entry) => entry.isFile && entry.name.endsWith('.rvdata2'));
  for (const { name } of files) {
    const path = joinPaths(nativeRoot, 'Data', name);
    graphs[name] = await parseRvdata2<Graph>(path);
    hashes[name] = await hashRmvaBytes(await readFile(path));
    required.delete(name);
  }
  if (required.size) throw new Error(`RMVA source is missing Data/${[...required].join(', Data/')}`);
  const infos = importMapInfosGraph(graphs['MapInfos.rvdata2']);
  const maps = Object.keys(infos.entries).map((id) => {
    const file = mapFile(Number(id));
    if (!graphs[file]) throw new Error(`RMVA MapInfos references missing Data/${file}`);
    return importRmvaMapGraph(file, graphs[file], joinPaths(nativeRoot, 'Data', file));
  });
  const state: RmvaProjectState = {
    version: 1, graphs, hashes,
    mapIds: Object.fromEntries(maps.map((map) => [map.mapId, Number(map.mapId)])),
    eventIds: Object.fromEntries(maps.map((map) => [map.mapId, Object.fromEntries(map.imported.events.map((event) => [event.eventId, Number(event.eventId)]))])),
    eventTemplate: defaults.Event,
    mapTemplate: defaults['Map001.rvdata2']
  };
  if (!state.eventTemplate || !state.mapTemplate) throw new Error('RMVA backend did not supply map/event defaults; update the RMVA backend.');
  project.maps = toStoreMaps(maps, 32);
  for (const [id, map] of Object.entries(project.maps)) {
    map.formatData = { rmvaMapId: state.mapIds[id] };
    const source = state.graphs[mapFile(state.mapIds[id])];
    if (source) seedWorkflowMapProperties(map as WorkflowMap, source);
  }
  applyRmvaMapOrganization(project, infos.entries, state.mapIds);
  project.lastActiveMapId = Object.keys(project.maps)[0];
  const documents = [...buildAllEventDocuments(maps), ...buildCommonEventGraphDocuments(graphs['CommonEvents.rvdata2'])];
  const byId = new Map(documents.map(doc => [doc.eventId, doc.definition]));
  const mapped = mapRmvaDatabase(RMVA_DATABASE_FILES.map((file) => ({ tableId: file.tableId, raw: graphs[file.path.slice(5)] }))).document;
  const database = await seedDatabaseCommandDrafts(mapped, {
    commonEvent: id => byId.get(id) ?? null, troops: graphs['Troops.rvdata2']
  });
  const initial: SavePlanFile[] = [
    ...Object.entries(project.maps).map(([id, map]) => ({ path: joinPaths(project.assetConfig.dataDir, `${id}.map.json`), contents: JSON.stringify(map, null, 2) })),
    ...Object.entries(database).map(([id, rows]) => ({ path: joinPaths(root, 'data', 'database', `${id}.json`), contents: JSON.stringify(rows, null, 2) })),
    ...documents.map((doc) => ({ path: joinPaths(root, 'data', 'events', `${doc.eventId}.event.json`), contents: JSON.stringify(doc.definition, null, 2) })),
    { path: statePath(root), contents: JSON.stringify(state) }
  ];
  for (const file of initial) {
    await mkdir(file.path.replace(/[\\/][^\\/]+$/, ''), { recursive: true });
    await safeWriteFile(file.path, file.contents, root);
  }
}

/** Project map keys remain stable native identities; names never become file paths. */
export function applyRmvaMapOrganization(
  project: GameProject,
  infos: Readonly<Record<string, ImportedMapInfo>>,
  mapIds: Readonly<Record<string, number>>
): void {
  const keys = new Map(Object.entries(mapIds).map(([key, id]) => [id, key]));
  for (const [key, map] of Object.entries(project.maps)) {
    const info = infos[String(mapIds[key])];
    if (!info || map.name !== undefined) continue;
    map.name = info.name;
    map.parentId = keys.get(info.parentId) ?? '';
    map.order = info.order;
    map.expanded = info.expanded;
  }
}

export async function readRmvaState(root: string): Promise<{ state: RmvaProjectState; hash: string }> {
  const path = statePath(root);
  if (!await exists(path)) {
    throw new Error('This RMVA project has no native save baseline. Create a new Medot RMVA project using Import existing game and select its RMProject folder. The original files have not been overwritten.');
  }
  const contents = await readFile(path);
  const state = JSON.parse(new TextDecoder().decode(contents)) as RmvaProjectState;
  if (state.version !== 1 || !state.graphs || !state.hashes || !state.mapIds || !state.eventIds || !state.eventTemplate || !state.mapTemplate) {
    throw new Error('Unsupported or incomplete .medot/rmva/state.json. Reimport this game into a new Medot project.');
  }
  return { state, hash: await hashRmvaBytes(contents) };
}

function allocateId(existing: Record<string, number>, key: string): number {
  if (existing[key] !== undefined) return existing[key];
  const numeric = /^\d+$/.test(key) ? Number(key) : 0;
  const used = new Set(Object.values(existing));
  let id = numeric > 0 && !used.has(numeric) ? numeric : 1;
  while (used.has(id)) id += 1;
  existing[key] = id;
  return id;
}

/** The retained native page a summary was imported from, matched by document identity. */
function nativePage(previousPages: readonly unknown[], summary: MapEventPageSummary, index: number): unknown {
  const parsed = parseMapEventPageId(summary.documentId);
  // A bare document id (a freshly-created event's implicit page) has no native
  // identity of its own; keep the ordinal behavior those documents relied on.
  return parsed === null ? previousPages[index] : previousPages[parsed.pageIndex];
}

/** An editor event with the native identity assigned before the last save. */
type WorkflowEvent = MapEvent & { nativeEventId?: unknown };

/** A positive integer native identity carried by an editor event, if any. */
function nativeEventIdentity(event: MapEvent): number | undefined {
  const value = (event as WorkflowEvent).nativeEventId;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * Seed saved allocations from identities assigned before this save, so an id
 * already referenced in an event document survives an unsaved deletion of the
 * event that originally owned it. A key pinned to a different native id is a
 * genuine conflict and must stop the save.
 */
function seedEventIdentities(mapping: Record<string, number>, events: Readonly<Record<string, MapEvent>>): void {
  for (const [key, event] of Object.entries(events)) {
    const native = nativeEventIdentity(event);
    if (native === undefined) continue;
    if (mapping[key] !== undefined && mapping[key] !== native) {
      throw new Error(`RMVA event ${key} has conflicting native identities ${mapping[key]} and ${native}`);
    }
    const owner = Object.keys(mapping).find((candidate) => candidate !== key && mapping[candidate] === native);
    if (owner !== undefined) {
      throw new Error(`RMVA event ${key} claims native identity ${native} already used by ${owner}`);
    }
    mapping[key] = native;
  }
}

function eventGraph(state: RmvaProjectState, old: ImportedRmvaMap | undefined, mapId: string, key: string, event: MapEvent): Graph {
  const mapping = state.eventIds[mapId] ??= {};
  const id = allocateEventId(mapping, key);
  const retained = old?.imported.events.find((entry) => Number(entry.eventId) === id);
  const origin = (event as RmvaAuthoringEvent).rmvaEventOrigin;
  const restored = origin?.graph?.__class === 'RPG::Event' && record(origin.graph.ivars) && origin.graph.ivars['@id'] === id ? origin : undefined;
  const graph = retained?._rmvaEvent ?? (restored ? structuredClone(restored.graph) : independentGraph(state.eventTemplate));
  if (!record(graph.ivars)) throw new Error(`Invalid native event ${mapId}/${key}`);
  graph.ivars['@id'] = id;
  graph.ivars['@x'] = event.x;
  graph.ivars['@y'] = event.y;
  const authoredName = 'nativeEventName' in event ? event.nativeEventName : undefined;
  if (typeof authoredName === 'string') graph.ivars['@name'] = authoredName;
  const pages = graph.ivars['@pages'];
  if (event.pages && record(pages) && Array.isArray(pages.items)) {
    const previousPages = pages.items;
    // A page document id keeps the native page it was imported from, so a
    // deleted/reordered page must follow that identity rather than its new
    // ordinal. Without this, deleting the first page hands its settings to the
    // surviving page whenever the surviving document has no page graph.
    pages.items = event.pages.map((summary, index) => nativePage(previousPages, summary, index) ?? newEventPage());
  }
  if ((retained?.triggerType ?? restored?.triggerType) !== event.triggerType && record(pages) && Array.isArray(pages.items)) {
    const first = pages.items[0];
    if (record(first) && record(first.ivars)) first.ivars['@trigger'] = event.triggerType === 'Touch' ? 1 : event.triggerType === 'Auto' ? 3 : 0;
  }
  return graph;
}

/** An undo after save can restore a MapInfo row whose live native entry is gone. */
function restoredMapInfo(map: WorkflowMap): ImportedMapInfo | undefined {
  const origin = map.formatData?.[RMVA_MAP_INFO_ORIGIN_KEY];
  if (!record(origin) || typeof origin.name !== 'string' || typeof origin.parentId !== 'number'
    || typeof origin.order !== 'number' || typeof origin.expanded !== 'boolean' || typeof origin.scrollX !== 'number'
    || typeof origin.scrollY !== 'number' || !record(origin._rmvaOpaque)) return undefined;
  return { name: origin.name, parentId: origin.parentId, order: origin.order, expanded: origin.expanded,
    scrollX: origin.scrollX, scrollY: origin.scrollY, _rmvaOpaque: origin._rmvaOpaque };
}

export interface PreparedRmvaProject {
  state: RmvaProjectState;
  stateHash: string;
  nativeRoot: string;
  maps: ImportedRmvaMap[];
  database: DatabaseDocument;
  originalGraphs: Record<string, Graph>;
  /** Initial native objects for seed-derived rows absent from the persisted tables. */
  databaseSeedOrigins: Readonly<Record<string, Readonly<Record<string, Graph>>>>;
}

/** Builds only in-memory graphs. A conversion failure returns no write plan. */
export async function prepareRmvaProject(context: ProjectSaveContext): Promise<PreparedRmvaProject> {
  const { project } = context;
  const { state, hash: stateHash } = await readRmvaState(project.projectPath);
  const originalGraphs = structuredClone(state.graphs);
  const databaseSeedOrigins: Record<string, Record<string, Graph>> = {};
  const nativeRoot = await resolveRmvaProjectRoot(project.projectPath);
  const database: DatabaseDocument = {};
  for (const file of context.databaseEntries) {
    const id = file.path.replace(/\\/g, '/').split('/').pop()?.replace(/\.json$/, '');
    if (id) database[id] = json(file) as Record<string, unknown>;
  }
  const events = new Map<string, EventDefinition>();
  for (const file of context.eventEntries) {
    if (!file.path.endsWith('.event.json')) continue;
    const doc = json(file) as EventDefinition;
    events.set(doc.metadata.id, doc);
  }
  for (const file of RMVA_DATABASE_FILES) {
    const graph = state.graphs[file.path.slice(5)];
    const rows = database[file.tableId] as Record<string, Record<string, unknown>> | undefined;
    if (file.tableId !== 'system' && rows && Array.isArray(graph.items)) {
      const independent = independentGraph(graph);
      const sources = Array.isArray(independent.items) ? independent.items : [];
      let seed: Awaited<ReturnType<typeof readRmvaDatabaseRowSeed>> | undefined;
      const deletedIds = Object.entries(rows).filter(([,row])=>row.__deleted===true).map(([id])=>Number(id));
      if(deletedIds.length) {
        if(Array.isArray(independent.items)) graph.items.splice(0,graph.items.length,...independent.items);
      }
      const deref = databaseCommandOrigins(graph);
      for (const [id, row] of Object.entries(rows)) {
        if(row.__deleted===true){if(Number(id)<graph.items.length)graph.items[Number(id)]=null;continue;}
        const fresh = hasRmvaDatabaseRowSeed(row);
        const slot = Number(id);
        if (fresh && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(slot) || slot >= 0xffffffff)) {
          throw new Error(`Invalid native RMVA row ID ${file.tableId}.${id}`);
        }
        if (graph.items[slot] == null && (fresh || typeof row.__copySourceId === 'string')) {
          const retained = typeof row.__copySourceId === 'string' ? sources.find(candidate =>
            record(candidate) && record(candidate.ivars) && String(candidate.ivars['@id']) === row.__copySourceId) : undefined;
          let source = retained;
          if (!source && fresh) {
            seed ??= await readRmvaDatabaseRowSeed(file.tableId);
            source = seed.row;
          }
          if (!record(source) || !record(source.ivars)) throw new Error(`Cannot copy RMVA database row ${file.tableId}.${id}`);
          const copied = structuredClone(source);
          copied.ivars = { ...source.ivars, '@id': slot };
          if (fresh) (databaseSeedOrigins[file.tableId] ??= {})[id] = structuredClone(copied);
          while (graph.items.length <= slot) graph.items.push(null);
          graph.items[slot] = copied;
        }
        if (fresh) patchRmvaDatabaseSeedFields(file.tableId, deref(graph.items[slot]), row, id, deref);
      }
    }
    if (file.tableId === 'system' && rows?.['1'] && record(graph.ivars)) {
      for (const descriptor of SCALAR_FIELD_DESCRIPTORS.system) {
        const value = rows['1'][descriptor.field];
        if (typeof value === descriptor.kind && descriptor.ivar in graph.ivars) graph.ivars[descriptor.ivar] = value;
      }
    } else patchTableGraph(file.tableId, graph, rows);
    const complex = patchComplexFields(file.tableId, graph, rows);
    if (complex.blockers.length) throw new Error(`RMVA database changes cannot be serialized: ${complex.blockers.join(', ')}`);
    if (file.tableId === 'system' && rows?.['1'] && record(graph.ivars)) {
      const system = rows['1'];
      const roots = new Map<number, Graph>();
      const collect = (value: unknown): void => {
        if (Array.isArray(value)) { value.forEach(collect); return; }
        if (!record(value)) return;
        if (typeof value.__id === 'number') roots.set(value.__id, value);
        Object.values(value).forEach(collect);
      };
      collect(graph);
      const patch = (native: unknown, plain: unknown): void => {
        if (record(native) && typeof native.__ref === 'number') native = roots.get(native.__ref);
        if (!record(native) || !record(native.ivars) || !record(plain)) return;
        for (const [key, value] of Object.entries(plain)) {
          const ivar = `@${key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)}`;
          if (!(ivar in native.ivars)) continue;
          if (record(value)) patch(native.ivars[ivar], value);
          else if (Array.isArray(value) && value.every(entry => typeof entry === 'string')) {
            const array = native.ivars[ivar];
            const target = record(array) && typeof array.__ref === 'number' ? roots.get(array.__ref) : array;
            if (record(target) && Array.isArray(target.items)) target.items = [...value];
          }
          else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') native.ivars[ivar] = value;
        }
      };
      for (const [field, ivar] of [['windowTone','@window_tone'],['terms','@terms'],['boat','@boat'],['ship','@ship'],['airship','@airship']]) patch(graph.ivars[ivar], system[field]);
    }
  }
  const commonGraph = state.graphs['CommonEvents.rvdata2'];
  const commonOrigins = databaseCommandOrigins(commonGraph);
  for (const doc of buildCommonEventGraphDocuments(commonGraph)) {
    const row = database.common_events?.[doc.rowId];
    const draft = isCommandRecord(row) ? commonCommands(row.list) : undefined;
    if (draft) { applyCommonCommandDraft(doc.rowGraph, draft, commonOrigins); continue; }
    if (isCommandRecord(row) && hasRmvaDatabaseRowSeed(row)) {
      // Fresh rows own their inline command draft. A stale legacy document
      // from a previously deleted row must never supply their command list.
      if (row.list === undefined) continue;
      throw new Error(`Invalid RMVA common-event command draft ${doc.rowId}`);
    }
    const stored = events.get(doc.eventId);
    if (!stored) throw new Error(`Missing RMVA common event document ${doc.eventId}. Open and save the event before saving the project.`);
    if (!applyCommonEventGraphDocument(doc.rowGraph, stored)) throw new Error(`Cannot apply RMVA common event ${doc.eventId}`);
  }
  const oldInfos = importMapInfosGraph(state.graphs['MapInfos.rvdata2']);
  const infos: Record<string, ImportedMapInfo> = {};
  const maps: ImportedRmvaMap[] = [];
  const activeIds = new Set<number>();
  // Retain numeric allocations for deleted maps so stale native files are never reused.
  for (const [key, current] of Object.entries(project.maps)) {
    const provenance = (current as WorkflowMap).formatData?.rmvaMapId;
    let renamed = false;
    if (typeof provenance === 'number' && Number.isInteger(provenance) && provenance > 0) {
      const previousKey = Object.keys(state.mapIds).find((candidate) => state.mapIds[candidate] === provenance);
      renamed = previousKey !== undefined && previousKey !== key;
      if (renamed && previousKey) {
        state.eventIds[key] = state.eventIds[previousKey] ?? {};
        delete state.mapIds[previousKey];
        delete state.eventIds[previousKey];
      }
      state.mapIds[key] = provenance;
    }
    const id = allocateId(state.mapIds, key);
    if (activeIds.has(id)) throw new Error(`Two editor maps reference native RMVA map ${id}. Recreate the duplicate map before saving.`);
    activeIds.add(id);
    (current as WorkflowMap).formatData = { ...(current as WorkflowMap).formatData, rmvaMapId: id };
    const file = mapFile(id);
    const source = state.graphs[file];
    const old = source ? importRmvaMapGraph(file, source) : undefined;
    const base = old ?? importRmvaMapGraph(file, independentGraph(state.mapTemplate));
    base.mapId = key;
    base.sourcePath = joinPaths(nativeRoot, 'Data', file);
    base.imported.width = current.width;
    base.imported.height = current.height;
    base.imported.tilesetId = current.tilesetId ?? 1;
    const nativeSource = source ?? base.source;
    base.imported._rmvaOpaque = applyRmvaMapProperties(
      base.imported._rmvaOpaque,
      workflowMapProperties(current as WorkflowMap, nativeSource),
      nativeSource
    );
    base.imported.layers = current.layers;
    const reserved = current.formatData?.rmvaEventIds;
    if (record(reserved)) {
      for (const [eventKey, native] of Object.entries(reserved)) {
        if (typeof native === 'number' && Number.isInteger(native) && native > 0) {
          seedEventIdentities(state.eventIds[key] ??= {}, { [eventKey]: { eventId: eventKey, x: 0, y: 0, triggerType: 'Action', nativeEventId: native } } as Record<string, WorkflowEvent>);
        }
      }
    }
    seedEventIdentities(state.eventIds[key] ??= {}, current.events);
    base.imported.events = Object.entries(current.events).map(([eventKey, event]) => {
      const graph = eventGraph(state, old, key, eventKey, event);
      Object.assign(event, { nativeEventId: state.eventIds[key][eventKey] });
      if (event.pages && record(graph.ivars)) {
        const nativePages = graph.ivars['@pages'];
        if (record(nativePages) && Array.isArray(nativePages.items)) {
          const previousPages = nativePages.items;
          nativePages.items = event.pages.map((summary,index) => {
            const document = events.get(summary.documentId);
            const page = document?.templateData?.page;
            return record(page) && record(page.ivars) ? independentGraph(page) : previousPages[index];
          });
        }
      }
      return { ...event, eventId: String(state.eventIds[key][eventKey]), _rmvaEvent: graph };
    });
    const docs = buildMapEventDocuments(base);
    for (const doc of docs) {
      const editorKey = Object.keys(state.eventIds[key] ?? {}).find((eventKey) => state.eventIds[key][eventKey] === Number(doc.rmvaEventId));
      const currentEvent = editorKey ? current.events[editorKey] : undefined;
      const documentId = currentEvent?.pages?.[doc.pageIndex]?.documentId;
      const numericDocumentId = `map${id}-ev${doc.rmvaEventId}-p${doc.pageIndex}`;
      const stored = events.get(documentId ?? doc.eventId) ?? events.get(numericDocumentId) ?? (doc.pageIndex === 0 && editorKey ? events.get(editorKey) : undefined);
      if (!stored) throw new Error(`Missing RMVA event document ${documentId ?? doc.eventId}. Open and save the event before saving the project.`);
      const nativeData = stored.templateData?.page;
      const definition = record(nativeData) ? { ...stored, templateData: { ...stored.templateData, page: independentGraph(nativeData) } } : stored;
      if (!applyEventDocument(base, { ...doc, definition })) throw new Error(`Cannot apply RMVA event document ${stored.metadata.id}`);
    }
    state.graphs[file] = buildMapGraph(base.imported);
    storeWorkflowMapProperties(current as WorkflowMap, state.graphs[file]);
    base.source = structuredClone(state.graphs[file]);
    maps.push(base);
    const previous = oldInfos.entries[String(id)] ?? restoredMapInfo(current);
    const parentKey = key.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    infos[String(id)] = previous ? {
      ...previous,
      ...(current.name !== undefined ? {
        name: current.name,
        parentId: current.parentId ? state.mapIds[current.parentId] ?? 0 : 0,
        order: current.order ?? previous.order,
        expanded: current.expanded ?? previous.expanded
      } : {}),
      ...(renamed ? { name: key.split(/[\\/]/).pop() ?? key, parentId: state.mapIds[parentKey] ?? 0 } : {})
    } : { name: current.name ?? key.split(/[\\/]/).pop() ?? key, parentId: state.mapIds[current.parentId ?? parentKey] ?? 0,
      order: current.order ?? maps.length, expanded: current.expanded ?? false, scrollX: 0, scrollY: 0, _rmvaOpaque: {} };
  }
  state.graphs['MapInfos.rvdata2'] = buildMapInfosGraph(infos);
  const system = state.graphs['System.rvdata2'];
  if (record(system.ivars) && '@start_map_id' in system.ivars && !activeIds.has(Number(system.ivars['@start_map_id']))) {
    system.ivars['@start_map_id'] = maps.length ? state.mapIds[maps[0].mapId] : 0;
    system.ivars['@start_x'] = 0;
    system.ivars['@start_y'] = 0;
  }
  const active = [...RMVA_DATABASE_FILES.map((file) => file.path.slice(5)), 'MapInfos.rvdata2', ...maps.map((map) => map.fileName)];
  if (state.hashes['Scripts.rvdata2'] && !await exists(joinPaths(rmvaScriptDirectory(context.project), 'scripts.config.json'))) active.push('Scripts.rvdata2');
  await Promise.all(
    active.map(async (file) => {
      const hash = state.hashes[file];
      if (!hash) return;
      const path = joinPaths(nativeRoot, 'Data', file);
      if (!await exists(path) || await hashRmvaBytes(await readFile(path)) !== hash) {
        throw new Error(`RMVA native data changed outside Medot: ${path}. Reimport the game into a new Medot project before saving.`);
      }
    })
  );
  return { state, stateHash, nativeRoot, maps, database, originalGraphs, databaseSeedOrigins };
}

export async function collectRmvaSaveFiles(context: ProjectSaveContext): Promise<SavePlanFile[]> {
  const snapshot = captureRmvaMapReceiptSnapshot(context);
  const prepared = await prepareRmvaProject(context);
  const { state, stateHash, nativeRoot } = prepared;
  acknowledgeRmvaMapReceipts(context, snapshot, state.graphs['System.rvdata2']);
  const active = new Set([...RMVA_DATABASE_FILES.map((file) => file.path.slice(5)), 'MapInfos.rvdata2', ...prepared.maps.map((map) => map.fileName)]);
  const files: SavePlanFile[] = [];
  for (const file of active) {
    // Preserve the exact source bytes when the editable view made no semantic
    // change. Native Marshal encoding may normalize object links on a dump.
    if (state.hashes[file] && marshalEqual(prepared.originalGraphs[file], state.graphs[file])) continue;
    const bytes = await serializeRvdata2Bytes(state.graphs[file]);
    files.push({ path: joinPaths(nativeRoot, 'Data', file), contents: bytes, expectedHash: state.hashes[file] ?? 'missing' });
    state.hashes[file] = await hashRmvaBytes(bytes);
  }
  files.push({ path: statePath(context.project.projectPath), contents: JSON.stringify(state), expectedHash: stateHash });
  return files;
}

export async function rmvaRunTargets(
  project: GameProject,
  windowsHost: boolean = isWindows()
): Promise<readonly ProjectRunTarget[]> {
  const targets: ProjectRunTarget[] = [];
  if (windowsHost) {
    const nativeRoot = await resolveRmvaProjectRoot(project.projectPath);
    // A stock Game.exe reads Game.ini and Data from its own directory, so an
    // external executable must be staged into RMProject and launched there.
    const runtime = await resolveRmvaNativeRuntime(project, nativeRoot);
    targets.push({ id: 'rmva-native', label: 'RPG Maker VX Ace', executable: runtime.executable, args: [], workingDirectory: nativeRoot,
      prepare: async () => {
        // Only an initialized script workspace takes ownership of the native archive.
        if (await exists(joinPaths(rmvaScriptDirectory(project), 'scripts.config.json'))) {
          await packRmvaScriptDirectory(project, undefined, undefined, { skipIfUpToDate: true });
        }
        if (runtime.sourceExecutable !== null) await stageRmvaNativeRuntime(project, nativeRoot);
      },
      ...(runtime.unavailableReason ? { unavailableReason: runtime.unavailableReason } : {}) });
  }
  if (project.settings?.backendEngineId === 'godot-rmva') {
    const executable = project.settings.runtimeExecutables?.['rmva-godot'] ?? '';
    const runtimeExists = await exists(joinPaths(project.projectPath, 'project.godot'));
    targets.push({ id: 'rmva-godot', label: 'Godot (.NET / RGSS-Godot)', executable, args: ['--path', normalizePath(project.projectPath)], workingDirectory: project.projectPath,
      prepare: async () => {
        await packRmvaScriptDirectory(project, undefined, undefined, { skipIfUpToDate: true });
        if (!await exists(joinPaths(project.projectPath, '.godot', 'mono', 'temp', 'bin', 'Debug', 'RGSS-Godot.dll'))) {
          await scaffoldRmvaGodot(project.projectPath, project);
        }
      },
      ...(!runtimeExists ? { unavailableReason: 'The copied RGSS-Godot runtime is missing project.godot. Recreate the project with the Godot engine.' } : !executable ? { unavailableReason: 'Choose a Godot .NET executable in the runtime settings. RGSS-Godot requires C# support.' } : !await exists(executable) ? { unavailableReason: `Configured Godot .NET executable does not exist: ${executable}` } : {}) });
  }
  return targets;
}

export function registerRmvaProjectWorkflow(): void {
  registerProjectScriptProvider('rmva-support', 'rmva', project => ({ label: project.settings?.backendEngineId === 'godot-rmva' ? 'Godot Ruby' : 'RMVA Ruby', prepareDirectory: () => prepareRmvaScriptDirectory(project), pack: (document, context) => packRmvaScriptDirectory(project, document, context), order: {
    load: () => loadRmvaScriptOrder(project), loadExisting: () => loadExistingRmvaScriptOrder(project), listUnregistered: () => listUnregisteredRmvaScripts(project), save: (document, context) => saveRmvaScriptOrder(project, document, context), insert: (document, index, name, context) => insertRmvaScript(project, document, index, name, context), include: (document, index, file, context) => includeRmvaScript(project, document, index, file, context)
  } }));
  registerProjectSaveHook('rmva-support', 'rmva', collectRmvaSaveFiles);
  registerProjectRunProvider('rmva-support', 'rmva', rmvaRunTargets);
}
