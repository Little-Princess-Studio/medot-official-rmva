import { dumpRvdata2, parseRvdata2 } from './templateBridge';
import type { JsonGraph } from './mapImport';

export const MAP_INFOS_PATH = 'Data/MapInfos.rvdata2';

export const MAPPED_MAP_INFO_IVARS = [
  '@name',
  '@parent_id',
  '@order',
  '@expanded',
  '@scroll_x',
  '@scroll_y'
] as const;

export type ImportedMapInfo = {
  name: string;
  parentId: number;
  order: number;
  expanded: boolean;
  scrollX: number;
  scrollY: number;
  readonly _rmvaOpaque: Record<string, unknown>;
};

export type ImportedRmvaMapInfos = {
  readonly sourcePath: string;
  readonly source: JsonGraph;
  readonly entries: Record<string, ImportedMapInfo>;
};

type RubyObjectNode = JsonGraph & {
  readonly __class: string;
  readonly ivars: Record<string, unknown>;
};

type RubyHashNode = JsonGraph & {
  readonly __class: 'Hash';
  readonly entries: readonly (readonly [unknown, unknown])[];
};

type RefNode = JsonGraph & {
  readonly __ref: number;
};

const MAPPED_IVAR_SET = new Set<string>(MAPPED_MAP_INFO_IVARS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRubyObject(value: unknown): value is RubyObjectNode {
  return isRecord(value) && typeof value['__class'] === 'string' && isRecord(value['ivars']);
}

function isRubyHash(value: unknown): value is RubyHashNode {
  return isRecord(value) && value['__class'] === 'Hash' && Array.isArray(value['entries']) &&
    value['entries'].every((entry) => Array.isArray(entry) && entry.length === 2);
}

function isRef(value: unknown): value is RefNode {
  return isRecord(value) && typeof value['__ref'] === 'number';
}

function buildIdMap(root: unknown): ReadonlyMap<number, Record<string, unknown>> {
  const ids = new Map<number, Record<string, unknown>>();
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!isRecord(node)) continue;
    const id = node['__id'];
    if (typeof id === 'number') {
      if (ids.has(id)) continue;
      ids.set(id, node);
    }
    if (isRubyHash(node)) {
      for (const [key, value] of node.entries) pending.push(key, value);
    } else if (isRubyObject(node)) {
      pending.push(...Object.values(node.ivars));
    }
  }
  return ids;
}

function dereference(value: unknown, ids: ReadonlyMap<number, Record<string, unknown>>): unknown {
  let current = value;
  const seen = new Set<number>();
  while (isRef(current)) {
    if (seen.has(current.__ref)) return current;
    seen.add(current.__ref);
    const resolved = ids.get(current.__ref);
    if (resolved === undefined) return current;
    current = resolved;
  }
  return current;
}

function stringIvar(ivars: Record<string, unknown>, ivar: string): string {
  const value = ivars[ivar];
  if (typeof value !== 'string') throw new Error(`Invalid RPG::MapInfo graph: ${ivar} must be a string`);
  return value;
}

function numberIvar(ivars: Record<string, unknown>, ivar: string): number {
  const value = ivars[ivar];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid RPG::MapInfo graph: ${ivar} must be a finite number`);
  }
  return value;
}

function booleanIvar(ivars: Record<string, unknown>, ivar: string): boolean {
  const value = ivars[ivar];
  if (typeof value !== 'boolean') throw new Error(`Invalid RPG::MapInfo graph: ${ivar} must be a boolean`);
  return value;
}

function importMapInfo(value: unknown, mapId: number, ids: ReadonlyMap<number, Record<string, unknown>>): ImportedMapInfo {
  const node = dereference(value, ids);
  if (!isRubyObject(node) || node.__class !== 'RPG::MapInfo') {
    throw new Error(`Invalid MapInfos graph: entry ${mapId} must be RPG::MapInfo`);
  }
  const opaque = Object.fromEntries(Object.entries(node.ivars).filter(([ivar]) => !MAPPED_IVAR_SET.has(ivar)));
  return {
    name: stringIvar(node.ivars, '@name'),
    parentId: numberIvar(node.ivars, '@parent_id'),
    order: numberIvar(node.ivars, '@order'),
    expanded: booleanIvar(node.ivars, '@expanded'),
    scrollX: numberIvar(node.ivars, '@scroll_x'),
    scrollY: numberIvar(node.ivars, '@scroll_y'),
    _rmvaOpaque: opaque
  };
}

export function importMapInfosGraph(source: JsonGraph, sourcePath = MAP_INFOS_PATH): ImportedRmvaMapInfos {
  if (!isRubyHash(source)) throw new Error('Invalid MapInfos graph: root must be a Hash');
  const ids = buildIdMap(source);
  const entries: Record<string, ImportedMapInfo> = {};
  for (const [key, value] of source.entries) {
    if (typeof key !== 'number' || !Number.isInteger(key)) {
      throw new Error('Invalid MapInfos graph: every key must be an integer map id');
    }
    entries[String(key)] = importMapInfo(value, key, ids);
  }
  return { sourcePath, source, entries };
}

export async function importRmvaMapInfos(projectPath = ''): Promise<ImportedRmvaMapInfos> {
  const normalizedRoot = projectPath.replace(/[\\/]+$/, '');
  const sourcePath = normalizedRoot.length === 0 ? MAP_INFOS_PATH : `${normalizedRoot}/${MAP_INFOS_PATH}`;
  const source = await parseRvdata2<JsonGraph>(sourcePath);
  return importMapInfosGraph(source, sourcePath);
}

export function buildMapInfosGraph(entries: Readonly<Record<string, ImportedMapInfo>>): JsonGraph {
  return {
    __class: 'Hash',
    entries: Object.entries(entries).map(([mapId, mapInfo]) => [
      Number(mapId),
      {
        __class: 'RPG::MapInfo',
        ivars: {
          ...mapInfo._rmvaOpaque,
          '@name': mapInfo.name,
          '@parent_id': mapInfo.parentId,
          '@order': mapInfo.order,
          '@expanded': mapInfo.expanded,
          '@scroll_x': mapInfo.scrollX,
          '@scroll_y': mapInfo.scrollY
        }
      }
    ])
  };
}

export async function exportRmvaMapInfos(
  imported: ImportedRmvaMapInfos,
  outputPath: string,
  allowedRoot: string
): Promise<void> {
  const jsonGraph = buildMapInfosGraph(imported.entries);
  await dumpRvdata2(outputPath, jsonGraph, allowedRoot);
}
