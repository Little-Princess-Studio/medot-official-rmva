import { dumpRvdata2 } from './templateBridge';
import type { RenderLayer } from '@core/store/useProjectStore';
import type { ImportedMap, ImportedMapEvent, JsonGraph } from './mapImport';

interface RubyObjectNode extends JsonGraph {
  __class: string;
  ivars: Record<string, unknown>;
}

interface RubyArrayNode extends JsonGraph {
  __class: 'Array';
  items: unknown[];
}

interface RubyHashNode extends JsonGraph {
  __class: 'Hash';
  entries: [unknown, unknown][];
}

const TILE_LAYER_NAMES = ['z0', 'z1', 'z2', 'shadow'] as const;
const TILE_STRIDE = 48;
const GLOBAL_TILE_STRIDE = 100000;
const EVENT_ID_PATTERN = /^0*(\d+)$/;

function rubyObject(className: string, ivars: Record<string, unknown>): RubyObjectNode {
  return {
    __class: className,
    ivars
  };
}

function rubyArray(items: unknown[]): RubyArrayNode {
  return {
    __class: 'Array',
    items
  };
}

function rubyHash(entries: [unknown, unknown][]): RubyHashNode {
  return {
    __class: 'Hash',
    entries
  };
}

function findLayer(layers: RenderLayer[], name: (typeof TILE_LAYER_NAMES)[number]): RenderLayer | undefined {
  return layers.find((layer) => layer.name === name);
}

function layerCell(layer: RenderLayer | undefined, x: number, y: number): number {
  const row = layer?.data[y];
  const value = row?.[x];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function rmvaTileId(globalId: number): number {
  if (globalId === 0) return 0;
  const tsIndex = Math.floor(globalId / GLOBAL_TILE_STRIDE);
  const localId = globalId % GLOBAL_TILE_STRIDE;
  return tsIndex * TILE_STRIDE + localId;
}

function buildTableData(importedMap: ImportedMap): RubyObjectNode {
  const items: number[] = [];

  for (let z = 0; z < TILE_LAYER_NAMES.length; z += 1) {
    const layerName = TILE_LAYER_NAMES[z];
    const layer = findLayer(importedMap.layers, layerName);
    for (let y = 0; y < importedMap.height; y += 1) {
      for (let x = 0; x < importedMap.width; x += 1) {
        const value = layerCell(layer, x, y);
        items.push(layerName === 'shadow' ? value : rmvaTileId(value));
      }
    }
  }

  return rubyObject('Table', {
    '@xsize': importedMap.width,
    '@ysize': importedMap.height,
    '@zsize': TILE_LAYER_NAMES.length,
    '@data': rubyArray(items)
  });
}

function eventHashKey(event: ImportedMapEvent): number | string {
  const match = EVENT_ID_PATTERN.exec(event.eventId);
  if (match === null) return event.eventId;
  return Number(match[1]);
}

function buildEvents(events: ImportedMapEvent[]): RubyHashNode {
  return rubyHash(events.map((event) => [eventHashKey(event), event._rmvaEvent]));
}

/** Top-level RPG::Map ivars that the map translator owns (mapped, not opaque). */
export const MAPPED_MAP_IVARS = ['@width', '@height', '@tileset_id', '@data', '@events'] as const;

/**
 * Rebuild the RPG::Map object-graph that {@link exportRmvaMap} dumps. Exposed so
 * the project exporter (T25) can run a fidelity diff against the exact graph
 * that gets written, without re-deriving the translation rules.
 */
export function buildMapGraph(importedMap: ImportedMap): RubyObjectNode {
  return rubyObject('RPG::Map', {
    ...importedMap._rmvaOpaque,
    '@width': importedMap.width,
    '@height': importedMap.height,
    '@tileset_id': importedMap.tilesetId,
    '@data': buildTableData(importedMap),
    '@events': buildEvents(importedMap.events)
  });
}

export async function exportRmvaMap(
  importedMap: ImportedMap,
  mapId: string,
  outputPath: string,
  allowedRoot: string
): Promise<void> {
  if (mapId.length === 0) {
    throw new Error('RMVA map export requires a map id');
  }

  const jsonGraph = buildMapGraph(importedMap);
  await dumpRvdata2(outputPath, jsonGraph, allowedRoot);
}
