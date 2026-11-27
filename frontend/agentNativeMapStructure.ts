import type { GameProject } from '@core/store/useProjectStore';
import manifest from './manifest.json';
import { normalizeRmvaMapProperties, readRmvaMapPropertiesFromGraph, RMVA_MAP_PROPERTIES_KEY, type RmvaMapAudio, type RmvaMapEncounter, type RmvaMapProperties } from './mapProperties';

export type StartCoordinates = { readonly x: number; readonly y: number };
export type PlayerStart = { readonly startMapId: number; readonly startX: number; readonly startY: number };
export type MapDimensions = { readonly width: number; readonly height: number };
export type MapPropertiesPatch = Readonly<Partial<Omit<RmvaMapProperties, 'encounters' | 'bgm' | 'bgs'>>> & {
  readonly tilesetId?: number;
  readonly encounters?: readonly (Readonly<Omit<RmvaMapEncounter, 'sourceIndex' | 'regionSet'>> & { readonly regionSet: readonly number[] })[];
  readonly bgm?: Readonly<RmvaMapAudio>;
  readonly bgs?: Readonly<RmvaMapAudio>;
};

export const RMVA_NATIVE_MAP_DIMENSION_MAX = 500;
const nativePlanes = manifest.contributes.projectTemplates.find(template => template.id === 'rmva')?.capabilities;
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

export class RmvaMapStructureError extends Error {
  readonly name = 'RmvaMapStructureError';
}

export function readPlayerStart(row: Record<string, unknown> | undefined): PlayerStart | null {
  const { startMapId, startX, startY } = row ?? {};
  return integer(startMapId, 0, Number.MAX_SAFE_INTEGER) && integer(startX, 0, Number.MAX_SAFE_INTEGER)
    && integer(startY, 0, Number.MAX_SAFE_INTEGER) ? { startMapId, startX, startY } : null;
}

export function nativePlayerStart(graph: Record<string, unknown>): PlayerStart | null {
  const ivars = graph.ivars;
  if (!ivars || typeof ivars !== 'object' || !('@start_map_id' in ivars) || !('@start_x' in ivars) || !('@start_y' in ivars)) return null;
  return readPlayerStart({ startMapId: ivars['@start_map_id'], startX: ivars['@start_x'], startY: ivars['@start_y'] });
}

export function inBounds(point: StartCoordinates, dimensions: MapDimensions): boolean {
  return integer(point.x, 0, dimensions.width - 1) && integer(point.y, 0, dimensions.height - 1);
}

export function resizeNativeMap(map: GameProject['maps'][string], size: MapDimensions, start?: StartCoordinates): void {
  const { width, height } = size;
  if (!integer(width, 1, RMVA_NATIVE_MAP_DIMENSION_MAX) || !integer(height, 1, RMVA_NATIVE_MAP_DIMENSION_MAX)) throw new RmvaMapStructureError('Invalid map dimensions');
  // RMVA locks plane order, so renaming a layer does not change its native role.
  if (!nativePlanes?.lockedLayers || !nativePlanes.protectedTileLayers.includes(3)
    || map.layers.length !== nativePlanes.mapLayerNames.length) throw new RmvaMapStructureError('VX Ace map requires four native planes');
  if (Object.values(map.events).some(event => !inBounds(event, size))) throw new RmvaMapStructureError('Resize would hide a native map event');
  if (start && !inBounds(start, size)) throw new RmvaMapStructureError('Resize would hide the player start');
  map.layers = map.layers.map(layer => ({ ...layer, data: Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => y < map.height && x < map.width ? layer.data[y]?.[x] ?? 0 : 0)) }));
  map.width = width;
  map.height = height;
}

export function setNativeMapProperties(map: GameProject['maps'][string], patch: MapPropertiesPatch, source: Record<string, unknown>): void {
  const { tilesetId, encounters, bgm, bgs, ...properties } = patch;
  if (tilesetId !== undefined) map.tilesetId = tilesetId;
  if (Object.keys(properties).length === 0 && encounters === undefined && bgm === undefined && bgs === undefined) return;
  const retained = map.formatData?.[RMVA_MAP_PROPERTIES_KEY];
  const baseline = normalizeRmvaMapProperties(retained) ?? readRmvaMapPropertiesFromGraph(source);
  const next: RmvaMapProperties = { ...baseline, ...properties,
    encounters: encounters?.map(({ troopId, weight, regionSet }, index) => ({ troopId, weight, regionSet: [...regionSet],
      sourceIndex: baseline.encounters[index]?.sourceIndex ?? -1 })) ?? baseline.encounters,
    bgm: bgm ? { ...bgm } : baseline.bgm, bgs: bgs ? { ...bgs } : baseline.bgs };
  map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: next };
}
