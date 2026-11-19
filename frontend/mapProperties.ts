import type { JsonGraph } from './mapImport';

/**
 * Editable RPG::Map metadata that lives outside the fields the map editor
 * already owns (`@width`, `@height`, `@data`, `@events`, `@tileset_id`).
 * Everything here is persisted as `formatData.rmvaProperties` on the Medot map
 * and patched onto the retained native `_rmvaOpaque` ivars on save, so unknown
 * ivars on the map, audio objects, and encounters survive untouched.
 */
export interface RmvaMapAudio {
  name: string;
  volume: number;
  pitch: number;
}

export interface RmvaMapEncounter {
  troopId: number;
  weight: number;
  regionSet: number[];
  sourceIndex?: number;
}

export interface RmvaMapProperties {
  displayName: string;
  /** 0: no loop, 1: vertical, 2: horizontal, 3: both. */
  scrollType: number;
  disableDashing: boolean;
  encounterStep: number;
  encounters: RmvaMapEncounter[];
  parallaxName: string;
  parallaxLoopX: boolean;
  parallaxLoopY: boolean;
  parallaxSx: number;
  parallaxSy: number;
  parallaxShow: boolean;
  specifyBattleback: boolean;
  /** Stored natively as `@battleback_floor_name` (RPG::Map#battleback1_name). */
  battleback1Name: string;
  /** Stored natively as `@battleback_wall_name` (RPG::Map#battleback2_name). */
  battleback2Name: string;
  autoplayBgm: boolean;
  bgm: RmvaMapAudio;
  autoplayBgs: boolean;
  bgs: RmvaMapAudio;
}

export const RMVA_MAP_PROPERTIES_KEY = 'rmvaProperties';

/** Native ivars written by {@link applyRmvaMapProperties}; all other ivars pass through. */
export const RMVA_MAP_PROPERTY_IVARS = [
  '@display_name',
  '@scroll_type',
  '@disable_dashing',
  '@encounter_step',
  '@encounter_list',
  '@parallax_name',
  '@parallax_loop_x',
  '@parallax_loop_y',
  '@parallax_sx',
  '@parallax_sy',
  '@parallax_show',
  '@specify_battleback',
  '@battleback_floor_name',
  '@battleback_wall_name',
  '@autoplay_bgm',
  '@bgm',
  '@autoplay_bgs',
  '@bgs'
] as const;

interface ObjectNode extends JsonGraph {
  __class: string;
  ivars: Record<string, unknown>;
}

interface ArrayNode extends JsonGraph {
  __class: 'Array';
  items: unknown[];
}

type Resolve = (value: unknown) => unknown;

const identity: Resolve = (value) => value;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isObjectNode(value: unknown): value is ObjectNode {
  return isRecord(value) && typeof value['__class'] === 'string' && isRecord(value['ivars']);
}

function isArrayNode(value: unknown): value is ArrayNode {
  return isRecord(value) && value['__class'] === 'Array' && Array.isArray(value['items']);
}

function isRef(value: unknown): value is JsonGraph & { __ref: number } {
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
    if (isArrayNode(node)) pending.push(...node.items);
    else if (isRecord(node['entries']) && Array.isArray(node['entries'])) {
      for (const entry of node['entries']) if (Array.isArray(entry)) pending.push(entry[0], entry[1]);
    } else if (isObjectNode(node)) pending.push(...Object.values(node.ivars));
  }
  return ids;
}

function createResolver(root: unknown): Resolve {
  const ids = buildIdMap(root);
  return (value) => {
    let current = value;
    const seen = new Set<number>();
    while (isRef(current)) {
      if (seen.has(current.__ref)) return current;
      seen.add(current.__ref);
      const target = ids.get(current.__ref);
      if (target === undefined) return current;
      current = target;
    }
    return current;
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function booleanValue(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function integer(value: unknown, fallback: number, min?: number, max?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  if (min !== undefined && rounded < min) return min;
  if (max !== undefined && rounded > max) return max;
  return rounded;
}

function regionIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const result: number[] = [];
  for (const entry of value) {
    const id = integer(entry, -1, 0, 63);
    if (id >= 0 && !result.includes(id)) result.push(id);
  }
  return result;
}

export function defaultRmvaMapAudio(volume = 100): RmvaMapAudio {
  return { name: '', volume, pitch: 100 };
}

/** RPG::Map defaults, matching `backend/rmva-ruby/rpg/map.rb`. */
export function defaultRmvaMapProperties(): RmvaMapProperties {
  return {
    displayName: '',
    scrollType: 0,
    disableDashing: false,
    encounterStep: 30,
    encounters: [],
    parallaxName: '',
    parallaxLoopX: false,
    parallaxLoopY: false,
    parallaxSx: 0,
    parallaxSy: 0,
    parallaxShow: false,
    specifyBattleback: false,
    battleback1Name: '',
    battleback2Name: '',
    autoplayBgm: false,
    bgm: defaultRmvaMapAudio(),
    autoplayBgs: false,
    bgs: defaultRmvaMapAudio(80)
  };
}

/** Normalize either a plain `{name,volume,pitch}` record or an `RPG::AudioFile` graph. */
export function readRmvaMapAudio(value: unknown, fallbackVolume = 100): RmvaMapAudio {
  const node = isObjectNode(value) ? value.ivars : isRecord(value) ? value : {};
  return {
    name: text(node['@name'] ?? node['name']),
    volume: integer(node['@volume'] ?? node['volume'], fallbackVolume, 0, 100),
    pitch: integer(node['@pitch'] ?? node['pitch'], 100, 50, 150)
  };
}

function readEncounters(value: unknown, resolve: Resolve): RmvaMapEncounter[] {
  const node = resolve(value);
  if (!isArrayNode(node)) return [];
  return node.items.flatMap((item, sourceIndex) => {
    const encounter = resolve(item);
    if (!isObjectNode(encounter)) return [];
    const regions = resolve(encounter.ivars['@region_set']);
    return [{
      troopId: integer(encounter.ivars['@troop_id'], 1, 1),
      weight: integer(encounter.ivars['@weight'], 10, 1),
      regionSet: regionIds(isArrayNode(regions) ? regions.items : regions),
      sourceIndex
    }];
  });
}

export function readRmvaMapPropertiesFromOpaque(
  opaque: Readonly<Record<string, unknown>>,
  resolve: Resolve = identity
): RmvaMapProperties {
  return {
    displayName: text(opaque['@display_name']),
    scrollType: integer(opaque['@scroll_type'], 0, 0, 3),
    disableDashing: booleanValue(opaque['@disable_dashing']),
    encounterStep: integer(opaque['@encounter_step'], 30, 1),
    encounters: readEncounters(resolve(opaque['@encounter_list']), resolve),
    parallaxName: text(opaque['@parallax_name']),
    parallaxLoopX: booleanValue(opaque['@parallax_loop_x']),
    parallaxLoopY: booleanValue(opaque['@parallax_loop_y']),
    parallaxSx: integer(opaque['@parallax_sx'], 0),
    parallaxSy: integer(opaque['@parallax_sy'], 0),
    parallaxShow: booleanValue(opaque['@parallax_show']),
    specifyBattleback: booleanValue(opaque['@specify_battleback']),
    battleback1Name: text(opaque['@battleback_floor_name']),
    battleback2Name: text(opaque['@battleback_wall_name']),
    autoplayBgm: booleanValue(opaque['@autoplay_bgm']),
    bgm: readRmvaMapAudio(resolve(opaque['@bgm'])),
    autoplayBgs: booleanValue(opaque['@autoplay_bgs']),
    bgs: readRmvaMapAudio(resolve(opaque['@bgs']), 80)
  };
}

/** Read metadata straight from a parsed `RPG::Map` graph (references resolved). */
export function readRmvaMapPropertiesFromGraph(graph: JsonGraph): RmvaMapProperties {
  const resolve = createResolver(graph);
  const root = resolve(graph);
  if (!isObjectNode(root) || root.__class !== 'RPG::Map') {
    throw new Error('Invalid RPG::Map graph: root must be RPG::Map');
  }
  return readRmvaMapPropertiesFromOpaque(root.ivars, resolve);
}

/**
 * Validate metadata restored from `formatData`. Returns `undefined` for shapes
 * that cannot be trusted, so a missing/older document never silently replaces
 * native values with defaults.
 */
export function normalizeRmvaMapProperties(value: unknown): RmvaMapProperties | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value['displayName'] !== 'string') return undefined;
  if (typeof value['scrollType'] !== 'number') return undefined;
  if (typeof value['disableDashing'] !== 'boolean') return undefined;
  if (typeof value['encounterStep'] !== 'number') return undefined;
  if (!Array.isArray(value['encounters'])) return undefined;
  if (typeof value['parallaxName'] !== 'string') return undefined;
  if (typeof value['parallaxLoopX'] !== 'boolean') return undefined;
  if (typeof value['parallaxLoopY'] !== 'boolean') return undefined;
  if (typeof value['parallaxSx'] !== 'number') return undefined;
  if (typeof value['parallaxSy'] !== 'number') return undefined;
  if (typeof value['parallaxShow'] !== 'boolean') return undefined;
  if (typeof value['specifyBattleback'] !== 'boolean') return undefined;
  if (typeof value['battleback1Name'] !== 'string') return undefined;
  if (typeof value['battleback2Name'] !== 'string') return undefined;
  if (typeof value['autoplayBgm'] !== 'boolean') return undefined;
  if (!isRecord(value['bgm'])) return undefined;
  if (typeof value['autoplayBgs'] !== 'boolean') return undefined;
  if (!isRecord(value['bgs'])) return undefined;

  return {
    displayName: value['displayName'],
    scrollType: integer(value['scrollType'], 0, 0, 3),
    disableDashing: value['disableDashing'],
    encounterStep: integer(value['encounterStep'], 30, 1),
    encounters: value['encounters'].flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const troopId = integer(entry['troopId'], 0, 1);
      if (troopId < 1) return [];
      return [{
        troopId,
        weight: integer(entry['weight'], 10, 1),
        regionSet: regionIds(entry['regionSet']),
        sourceIndex: typeof entry['sourceIndex'] === 'number' ? entry['sourceIndex'] : undefined
      }];
    }),
    parallaxName: value['parallaxName'],
    parallaxLoopX: value['parallaxLoopX'],
    parallaxLoopY: value['parallaxLoopY'],
    parallaxSx: integer(value['parallaxSx'], 0),
    parallaxSy: integer(value['parallaxSy'], 0),
    parallaxShow: value['parallaxShow'],
    specifyBattleback: value['specifyBattleback'],
    battleback1Name: value['battleback1Name'],
    battleback2Name: value['battleback2Name'],
    autoplayBgm: value['autoplayBgm'],
    bgm: readRmvaMapAudio(value['bgm']),
    autoplayBgs: value['autoplayBgs'],
    bgs: readRmvaMapAudio(value['bgs'], 80)
  };
}

export function isRmvaMapProperties(value: unknown): value is RmvaMapProperties {
  return normalizeRmvaMapProperties(value) !== undefined;
}

function mergeAudio(
  value: unknown,
  audio: RmvaMapAudio,
  className: 'RPG::BGM' | 'RPG::BGS',
  resolve: Resolve
): ObjectNode {
  const existing = resolve(value);
  const node = isObjectNode(existing) ? existing : undefined;
  return {
    ...node,
    __class: node?.__class ?? className,
    ivars: {
      ...node?.ivars,
      '@name': audio.name,
      '@volume': audio.volume,
      '@pitch': audio.pitch
    }
  };
}

function mergeEncounters(value: unknown, encounters: readonly RmvaMapEncounter[], resolve: Resolve): ArrayNode {
  const existing = resolve(value);
  const node = isArrayNode(existing) ? existing : undefined;
  const previousItems = node ? node.items.map(resolve) : [];
  return {
    ...node,
    __class: 'Array',
    items: encounters.map((encounter, index) => {
      const previous = previousItems[encounter.sourceIndex ?? index];
      const merged = isObjectNode(previous) ? previous : undefined;
      const previousRegions = resolve(merged?.ivars['@region_set']);
      const regions = isArrayNode(previousRegions) ? previousRegions : undefined;
      return {
        ...merged,
        __class: merged?.__class ?? 'RPG::Map::Encounter',
        ivars: {
          ...merged?.ivars,
          '@troop_id': encounter.troopId,
          '@weight': encounter.weight,
          '@region_set': { ...regions, __class: 'Array', items: [...encounter.regionSet] }
        }
      };
    })
  };
}

function sameAudio(left: RmvaMapAudio, right: RmvaMapAudio): boolean {
  return left.name === right.name && left.volume === right.volume && left.pitch === right.pitch;
}

function sameEncounterSet(left: readonly RmvaMapEncounter[], right: readonly RmvaMapEncounter[]): boolean {
  return left.length === right.length && left.every((entry, index) => {
    const other = right[index];
    return other !== undefined &&
      entry.troopId === other.troopId &&
      entry.weight === other.weight &&
      entry.regionSet.length === other.regionSet.length &&
      entry.regionSet.every((region, regionIndex) => region === other.regionSet[regionIndex]);
  });
}

/**
 * Return a copy of the native map's non-owned ivars with the editable
 * properties applied. Unknown map/audio/encounter ivars are retained, and an
 * unchanged property keeps its original graph node (including any `__ref`), so
 * opening and saving a project never rewrites native data it did not edit.
 */
export function applyRmvaMapProperties(
  opaque: Readonly<Record<string, unknown>>,
  properties: RmvaMapProperties,
  source?: JsonGraph
): Record<string, unknown> {
  const resolve = createResolver(source ?? opaque);
  const next = normalizeRmvaMapProperties(properties) ?? properties;
  const current = readRmvaMapPropertiesFromOpaque(opaque, resolve);
  const defaults = defaultRmvaMapProperties();
  const out: Record<string, unknown> = { ...opaque };
  const write = (ivar: string, value: unknown): void => {
    if (opaque[ivar] !== value) out[ivar] = value;
  };
  // An absent ivar that still holds the RPG::Map default is left absent, so
  // synthetic or older graphs keep their exact shape.
  const writeIfMeaningful = (ivar: string, value: unknown, fallback: unknown): void => {
    if (ivar in opaque) write(ivar, value);
    else if (value !== fallback) out[ivar] = value;
  };
  writeIfMeaningful('@display_name', next.displayName, defaults.displayName);
  writeIfMeaningful('@scroll_type', next.scrollType, defaults.scrollType);
  writeIfMeaningful('@disable_dashing', next.disableDashing, defaults.disableDashing);
  writeIfMeaningful('@encounter_step', next.encounterStep, defaults.encounterStep);
  if (!sameEncounterSet(current.encounters, next.encounters)) {
    out['@encounter_list'] = mergeEncounters(resolve(opaque['@encounter_list']), next.encounters, resolve);
  } else if (!('@encounter_list' in opaque) && next.encounters.length > 0) {
    out['@encounter_list'] = mergeEncounters(undefined, next.encounters, resolve);
  }
  writeIfMeaningful('@parallax_name', next.parallaxName, defaults.parallaxName);
  writeIfMeaningful('@parallax_loop_x', next.parallaxLoopX, defaults.parallaxLoopX);
  writeIfMeaningful('@parallax_loop_y', next.parallaxLoopY, defaults.parallaxLoopY);
  writeIfMeaningful('@parallax_sx', next.parallaxSx, defaults.parallaxSx);
  writeIfMeaningful('@parallax_sy', next.parallaxSy, defaults.parallaxSy);
  writeIfMeaningful('@parallax_show', next.parallaxShow, defaults.parallaxShow);
  writeIfMeaningful('@specify_battleback', next.specifyBattleback, defaults.specifyBattleback);
  writeIfMeaningful('@battleback_floor_name', next.battleback1Name, defaults.battleback1Name);
  writeIfMeaningful('@battleback_wall_name', next.battleback2Name, defaults.battleback2Name);
  if (!sameAudio(current.bgm, next.bgm)) {
    out['@bgm'] = mergeAudio(resolve(opaque['@bgm']), next.bgm, 'RPG::BGM', resolve);
  } else if (!('@bgm' in opaque) && !sameAudio(next.bgm, defaults.bgm)) {
    out['@bgm'] = mergeAudio(undefined, next.bgm, 'RPG::BGM', resolve);
  }
  writeIfMeaningful('@autoplay_bgm', next.autoplayBgm, defaults.autoplayBgm);
  if (!sameAudio(current.bgs, next.bgs)) {
    out['@bgs'] = mergeAudio(resolve(opaque['@bgs']), next.bgs, 'RPG::BGS', resolve);
  } else if (!('@bgs' in opaque) && !sameAudio(next.bgs, defaults.bgs)) {
    out['@bgs'] = mergeAudio(undefined, next.bgs, 'RPG::BGS', resolve);
  }
  writeIfMeaningful('@autoplay_bgs', next.autoplayBgs, defaults.autoplayBgs);
  return out;
}
