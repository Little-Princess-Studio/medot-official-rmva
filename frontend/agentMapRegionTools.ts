import { contentRevision } from '@core/agent/editOperations';
import { createMapOwnerTools } from '@core/agent/mapOwnerTools';
import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { useProjectStore } from '@core/store/useProjectStore';
import { inBounds, RmvaMapStructureError, type MapDimensions, type StartCoordinates } from './agentNativeMapStructure';
import manifest from './manifest.json';

const plane = 3;
const capabilities = manifest.contributes.projectTemplates.find(template => template.id === 'rmva')?.capabilities;
const mask = 0x3f00;
const limit = 4096;
const axis = { type: 'integer', minimum: 0 } as const;
const region = { type: 'integer', minimum: 0, maximum: 63 } as const;
const coordinates = { x: axis, y: axis } as const;
const schema = (properties: Record<string, unknown>, required: readonly string[]) => ({ type: 'object', properties, required, additionalProperties: false });
const point = schema(coordinates, ['x', 'y']);
const geometry = { start: point, end: point } as const;
const base = { mapId: { type: 'string' } } as const;
const edit = { ...base, expectedRevision: { type: 'string' }, operationId: { type: 'string' } } as const;
const requiredEdit = ['mapId', 'expectedRevision'] as const;

function readPoint(raw: unknown, size: MapDimensions): StartCoordinates {
  if (!raw || typeof raw !== 'object' || !('x' in raw) || !('y' in raw) || typeof raw.x !== 'number' || typeof raw.y !== 'number'
    || !inBounds({ x: raw.x, y: raw.y }, size)) throw new RmvaMapStructureError('Invalid region coordinate');
  return { x: raw.x, y: raw.y };
}

function regionValue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 63) throw new RmvaMapStructureError('Invalid region ID');
  return value;
}

function rectangle(start: StartCoordinates, end: StartCoordinates): StartCoordinates[] {
  const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
  const width = Math.abs(start.x - end.x) + 1, height = Math.abs(start.y - end.y) + 1;
  if (width * height > limit) throw new RmvaMapStructureError('Region rectangle exceeds 4096 cells');
  return Array.from({ length: width * height }, (_, i) => ({ x: x + i % width, y: y + Math.floor(i / width) }));
}

export function createRmvaRegionTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const project = store.project;
  const writer = createMapOwnerTools(projectPath, { allowedProtectedLayers: [plane] }).find(tool => tool.name === 'map.tiles.apply');
  if (!writer) throw new RmvaMapStructureError('Map tile owner unavailable');
  const name = 'rmva-support.map.regions';
  const owner = { owner: 'rmva-support', scope: 'project', majorVersion: 1 } as const;
  const current = (context?: ToolInvocationContext) => {
    context?.signal?.throwIfAborted();
    if (store.project !== project || project.projectPath !== projectPath || context?.isCurrentProject?.() === false) {
      throw new RmvaMapStructureError('Operation project is no longer current');
    }
  };
  const target = (mapId: unknown) => {
    if (typeof mapId !== 'string' || !Object.prototype.hasOwnProperty.call(project.maps, mapId)) throw new RmvaMapStructureError('Missing RMVA map');
    const map = project.maps[mapId];
    const layer = map.layers[plane];
    if (!capabilities?.protectedTileLayers.includes(plane) || map.layers.length !== 4 || !layer) {
      throw new RmvaMapStructureError('VX Ace map requires the packed fourth plane');
    }
    const packed = ({ x, y }: StartCoordinates) => layer.data[y]?.[x] ?? 0;
    return { mapId, map, packed, read: (p: StartCoordinates) => (packed(p) & mask) >>> 8 };
  };
  const mutation = (op: 'apply' | 'fill' | 'rectangle', description: string, inputSchema: ToolDefinition['inputSchema']): ToolDefinition => ({
    ...owner, name: `${name}.${op}`, effect: 'edit', audience: 'specialist', audited: true, batchPlan: 'allow', codeModeOnly: true, description, inputSchema,
    async invoke(args, context) {
      current(context);
      const { map, mapId, read, packed } = target(args.mapId);
      const revision = contentRevision(map);
      const cells = ((): readonly (StartCoordinates & { readonly regionId: number })[] => {
        switch (op) {
        case 'apply':
          if (!Array.isArray(args.cells) || args.cells.length < 1 || args.cells.length > limit) throw new RmvaMapStructureError('Invalid region batch size');
          return args.cells.map((cell: unknown) => {
            if (!cell || typeof cell !== 'object' || !('regionId' in cell)) throw new RmvaMapStructureError('Missing region ID');
            return { ...readPoint(cell, map), regionId: regionValue(cell.regionId) };
          });
        case 'rectangle': {
          const regionId = regionValue(args.regionId);
          return rectangle(readPoint(args.start, map), readPoint(args.end, map)).map(p => ({ ...p, regionId }));
        }
        case 'fill': {
          const regionId = regionValue(args.regionId);
          const start = readPoint(args.start, map);
          const seed = read(start);
          const points = [start];
          if (seed !== regionId) {
            const seen = new Set([start.y * map.width + start.x]);
            for (const { x, y } of points) {
              for (const p of [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 }]) {
                if (!inBounds(p, map)) continue;
                const index = p.y * map.width + p.x;
                if (seen.has(index)) continue;
                seen.add(index);
                if (read(p) !== seed) continue;
                if (points.length === limit) throw new RmvaMapStructureError('Region fill exceeds 4096 cells');
                points.push(p);
              }
            }
          }
          return points.map(p => ({ ...p, regionId }));
        }
        }
      })().map(({ x, y, regionId }) => ({ x, y, layer: plane, value: (packed({ x, y }) & 0xffff & ~mask) | (regionId << 8) }));
      if (args.expectedRevision !== await revision) throw new RmvaMapStructureError('Map revision changed; read regions before editing');
      current(context);
      return writer.invoke({ mapId, expectedRevision: args.expectedRevision, operationId: args.operationId, cells }, context);
    }
  });
  return [
    { ...owner, name: `${name}.read`, effect: 'read', audience: 'readers', persistence: 'none', codeModeOnly: true,
      description: 'Read VX Ace region IDs from an inclusive rectangle of up to 4096 cells.',
      inputSchema: schema({ ...base, ...geometry }, ['mapId', 'start', 'end']),
      async invoke(args, context) {
        current(context);
        const { map, mapId, read } = target(args.mapId);
        const cells = rectangle(readPoint(args.start, map), readPoint(args.end, map)).map(p => ({ ...p, regionId: read(p) }));
        const revision = await contentRevision(map);
        current(context);
        return { mapId, revision, cells };
      } },
    mutation('apply', 'Set VX Ace region IDs in a bounded batch, preserving shadow and reserved bits and sharing map history.',
      schema({ ...edit, cells: { type: 'array', minItems: 1, maxItems: limit, items: schema({ ...coordinates, regionId: region }, ['x', 'y', 'regionId']) } }, [...requiredEdit, 'cells'])),
    mutation('fill', 'Set the region ID of up to 4096 cells connected four ways to a seed with the same region ID.',
      schema({ ...edit, start: point, regionId: region }, [...requiredEdit, 'start', 'regionId'])),
    mutation('rectangle', 'Set the region ID in an inclusive rectangle of up to 4096 cells.',
      schema({ ...edit, ...geometry, regionId: region }, [...requiredEdit, 'start', 'end', 'regionId']))
  ];
}
