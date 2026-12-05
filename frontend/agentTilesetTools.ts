import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { useEditorApi } from '@core/store/editorApi';
import { contentRevision, registerOperationReader, runEditOperation } from '@core/agent/editOperations';
import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import { normalizePath, joinPaths } from '@core/utils/path';
import { readFile, readTextFile } from '@tauri-apps/plugin-fs';
import { invoke } from '@tauri-apps/api/core';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import {
  buildRmvaNormalTilesetSheet,
  RMVA_FLAG_STAR_SKIP,
  RMVA_SHEET_BASE_IDS,
  type RmvaNormalSheetSlot,
  type RmvaPixelFrame
} from './rmvaTilesetSheet';

interface TilesetPackSidecarPrefab {
  readonly id: string;
  readonly name?: string;
  readonly category?: string;
  readonly description?: string;
  readonly layerIndex?: number;
  readonly layerName: string;
  readonly blocked: boolean;
  readonly cell: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly rect?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly tileIds: readonly (readonly number[])[];
  readonly occurrenceCount: number;
}

interface TilesetPackSidecarPlacement {
  readonly prefabId: string;
  readonly layerIndex?: number;
  readonly layerName: string;
  readonly sourceRect?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly sourceCell: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
}

interface TilesetPackSidecar {
  readonly version?: number;
  readonly tileSize?: number;
  readonly tileFlags?: Readonly<Record<string, number>>;
  readonly prefabs?: readonly TilesetPackSidecarPrefab[];
  readonly placements?: readonly TilesetPackSidecarPlacement[];
}

async function tryReadTilesetSidecar(rmvaRoot: string, rawName: string): Promise<{ readonly path: string; readonly data: TilesetPackSidecar } | null> {
  for (const suffix of ['.tileset.json', '.json']) {
    const candidate = normalizePath(joinPaths(rmvaRoot, 'Graphics', 'Tilesets', `${rawName}${suffix}`));
    try {
      const text = await readTextFile(candidate);
      const parsed = JSON.parse(text) as TilesetPackSidecar;
      if (parsed && typeof parsed === 'object' && parsed.tileFlags && typeof parsed.tileFlags === 'object') {
        return { path: candidate, data: parsed };
      }
    } catch {
      // Sidecar is optional; fall back to PNG alpha decoding.
    }
  }
  return null;
}

const textEncoder = new TextEncoder();

async function writeSidecarAtomic(projectPath: string, sidecarPath: string, data: TilesetPackSidecar): Promise<void> {
  const bytes = Array.from(textEncoder.encode(JSON.stringify(data, null, 2)));
  await invoke('asset_landing_commit', {
    projectRoot: projectPath,
    allowedRoot: projectPath,
    files: [{ path: sidecarPath, contents: bytes, preconditions: [] }]
  });
}

async function decodePngBytes(bytes: Uint8Array): Promise<RmvaPixelFrame> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'image/png' });
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable for tileset decoding');
    ctx.drawImage(bitmap, 0, 0);
    const img = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: img.width, height: img.height, data: img.data };
  } finally {
    bitmap.close();
  }
}

const NAMESPACE = 'rmva-support.tileset';
const SLOT_INDEX: Readonly<Record<RmvaNormalSheetSlot, number>> = {
  A5: 4,
  B: 5,
  C: 6,
  D: 7,
  E: 8
};

interface TilesetRowLike {
  id?: string | number;
  name?: string;
  tilesetNames?: string[];
  flags?: { xsize: number; ysize: number; zsize: number; data: number[] };
}

function isNormalSlot(value: unknown): value is RmvaNormalSheetSlot {
  return value === 'A5' || value === 'B' || value === 'C' || value === 'D' || value === 'E';
}

function resolveSheetForSlot(
  row: TilesetRowLike,
  slot: RmvaNormalSheetSlot
): { readonly sheetName: string; readonly baseTileId: number } {
  const sheetName = row.tilesetNames?.[SLOT_INDEX[slot]] ?? '';
  if (!sheetName) {
    throw new Error(`Tileset ${String(row.id ?? '')} slot ${slot} has no bound sheet`);
  }
  return { sheetName, baseTileId: RMVA_SHEET_BASE_IDS[slot] };
}

function defaultSemanticName(prefab: TilesetPackSidecarPrefab): { readonly name: string; readonly category: string } {
  if (prefab.name) {
    return { name: prefab.name, category: prefab.category ?? (prefab.blocked ? 'object' : 'floor') };
  }
  const layer = prefab.layerName.toLowerCase();
  if (!prefab.blocked || layer.includes('floor') || layer.includes('ground')) {
    return { name: `floor_tile_${prefab.id.replace(/^prefab-/, '')}`, category: 'floor' };
  }
  if (prefab.layerIndex === 0 || layer.includes('wall')) {
    return { name: `wall_${prefab.cell.w}x${prefab.cell.h}_${prefab.id.replace(/^prefab-/, '')}`, category: 'wall' };
  }
  if (prefab.layerIndex === 1 || layer.includes('furniture')) {
    return { name: `furniture_${prefab.cell.w}x${prefab.cell.h}_${prefab.id.replace(/^prefab-/, '')}`, category: 'furniture' };
  }
  return { name: `prop_${prefab.cell.w}x${prefab.cell.h}_${prefab.id.replace(/^prefab-/, '')}`, category: 'prop' };
}

export function createRmvaTilesetTools(projectPath: string): ToolDefinition[] {
  const projectStore = useProjectStore();
  const database = useDatabaseStore();
  const project = projectStore.project;

  const assertCurrent = (context?: ToolInvocationContext): void => {
    if (
      context?.signal?.aborted ||
      context?.isCurrentProject?.() === false ||
      projectStore.project !== project ||
      normalizePath(project.projectPath) !== normalizePath(projectPath)
    ) {
      throw new Error('Tileset tool project is no longer current');
    }
  };

  const revision = (): Promise<string> => contentRevision(database.database);

  registerOperationReader(projectPath, 'rmvaTileset', async (ref, fields) => {
    assertCurrent();
    const row = database.getRow('tilesets', String(ref.id)) as TilesetRowLike | undefined;
    if (!row) return null;
    const out: Record<string, unknown> = {};
    for (const field of fields) {
      out[field] = (row as Record<string, unknown>)[field] ?? null;
    }
    return { revision: await revision(), fields: out };
  });

  return [
    {
      name: `${NAMESPACE}.bindSheet`,
      owner: 'rmva-support',
      scope: 'project',
      majorVersion: 1,
      effect: 'edit',
      audited: true,
      audience: 'specialist',
      persistence: 'draftApplied',
      batchPlan: 'allow',
      description:
        'Bind a PNG already landed in Graphics/Tilesets into a Database -> Tilesets row slot (A5 for floors, or B/C/D/E for objects/decor) and automatically compute or apply RMVA 32x32 tile passability flags from the sidecar .tileset.json or PNG alpha channel (walkable=0, blocked=15, empty=16). Requires expectedRevision from rmva-support.database.read.',
      inputSchema: {
        type: 'object',
        properties: {
          tilesetId: { type: 'string', minLength: 1, maxLength: 32 },
          slot: { type: 'string', enum: ['A5', 'B', 'C', 'D', 'E'] },
          sheetName: { type: 'string', minLength: 1, maxLength: 192 },
          defaultBlocked: { type: 'boolean' },
          alphaCoverageThreshold: { type: 'number', minimum: 0.01, maximum: 1 },
          expectedRevision: { type: 'string', minLength: 1 },
          operationId: { type: 'string' }
        },
        required: ['tilesetId', 'slot', 'sheetName', 'defaultBlocked', 'expectedRevision'],
        additionalProperties: false
      },
      async invoke(args, context) {
        assertCurrent(context);
        const tilesetId = String(args.tilesetId);
        if (!isNormalSlot(args.slot)) throw new Error('Invalid RMVA tileset slot; expected A5, B, C, D, or E');
        const slot = args.slot;
        const rawName = String(args.sheetName).replace(/\.png$/i, '').trim();
        if (!rawName || /[\\/]/.test(rawName)) throw new Error('sheetName must be a bare basename in Graphics/Tilesets');
        const defaultBlocked = args.defaultBlocked === true;
        const threshold = typeof args.alphaCoverageThreshold === 'number' ? args.alphaCoverageThreshold : 0.2;

        const rmvaRoot = await resolveRmvaProjectRoot(projectPath);
        const pngPath = normalizePath(joinPaths(rmvaRoot, 'Graphics', 'Tilesets', `${rawName}.png`));
        const bytes = await readFile(pngPath);
        assertCurrent(context);

        const decoded = await decodePngBytes(bytes);
        const sidecarFile = await tryReadTilesetSidecar(rmvaRoot, rawName);
        const sidecar = sidecarFile?.data ?? null;
        const baseTileId = RMVA_SHEET_BASE_IDS[slot];
        const flagPatches: Record<number, number> = {};
        let opaqueCount = 0;
        let blockedCount = 0;

        if (sidecar?.tileFlags) {
          const maxLocal = slot === 'A5' ? 127 : 255;
          for (const [localStr, rawFlag] of Object.entries(sidecar.tileFlags)) {
            const localIdx = Number(localStr);
            if (!Number.isInteger(localIdx) || localIdx < 0 || localIdx > maxLocal) continue;
            const globalTileId = baseTileId + localIdx;
            const flag = globalTileId === 0 ? RMVA_FLAG_STAR_SKIP : Number(rawFlag);
            flagPatches[globalTileId] = flag;
            if (flag !== RMVA_FLAG_STAR_SKIP) {
              opaqueCount += 1;
              if ((flag & 0x0f) === 0x0f) blockedCount += 1;
            }
          }
        } else {
          const built = buildRmvaNormalTilesetSheet(decoded, {
            slot,
            defaultBlocked,
            alphaCoverageThreshold: threshold
          });
          Object.assign(flagPatches, built.flagPatches);
          opaqueCount = built.tiles.filter((tile) => tile.opaquePixels >= Math.round(32 * 32 * threshold)).length;
          blockedCount = built.tiles.filter((tile) => tile.blocked).length;
        }

        const slotIndex = SLOT_INDEX[slot];
        const { operationId, ...request } = args;
        const operation = await runEditOperation(projectPath, {
          operationId,
          tool: `${NAMESPACE}.bindSheet`,
          request,
          context,
          prepare: async () => {
            assertCurrent(context);
            const currentRev = await revision();
            if (args.expectedRevision !== currentRev) {
              throw new Error('Database revision changed; read tilesets again');
            }
            const existing = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
            if (!existing) throw new Error(`Tileset row ${tilesetId} does not exist`);
            if (!Array.isArray(existing.tilesetNames) || existing.tilesetNames.length !== 9) {
              throw new Error(`Tileset row ${tilesetId} has invalid tilesetNames`);
            }
            if (!existing.flags || !Array.isArray(existing.flags.data)) {
              throw new Error(`Tileset row ${tilesetId} has invalid flags table`);
            }

            const nextNames = [...existing.tilesetNames];
            nextNames[slotIndex] = rawName;
            const nextFlagsData = [...existing.flags.data];
            for (const [idStr, flag] of Object.entries(flagPatches)) {
              const idNum = Number(idStr);
              if (idNum >= 0 && idNum < nextFlagsData.length) {
                nextFlagsData[idNum] = flag;
              }
            }
            const nextRow = {
              ...existing,
              tilesetNames: nextNames,
              flags: { ...existing.flags, data: nextFlagsData }
            };

            const nextDb = {
              ...database.database,
              tilesets: { ...(database.database.tilesets ?? {}), [tilesetId]: nextRow }
            };
            const afterRev = await contentRevision(nextDb);
            return {
              objectRef: { projectId: canonicalProjectIdentity(projectPath), kind: 'rmvaTileset', id: tilesetId },
              before: { revision: currentRev, fields: { tilesetNames: existing.tilesetNames } },
              after: { revision: afterRev, fields: { tilesetNames: nextNames } },
              persistence: 'memory',
              read: async () => {
                const cur = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
                return cur ? { revision: await revision(), fields: { tilesetNames: cur.tilesetNames } } : null;
              },
              apply: () => {
                assertCurrent(context);
                database.setRow('tilesets', tilesetId, nextRow);
              }
            };
          }
        });

        const walkableTileCount = opaqueCount - blockedCount;
        const warnings: string[] = [];
        if (slot === 'A5' && walkableTileCount === 0 && opaqueCount > 0) {
          warnings.push('walkableTileCount is 0 on floor slot A5: all opaque tiles are marked blocked (flag 15). Pass defaultBlocked: false on bindSheet (or mode: "tiles" on tilesetPack) so players can walk on floor tiles.');
        }

        return {
          status: 'applied',
          tilesetId,
          slot,
          slotIndex,
          baseTileId,
          sheetName: rawName,
          sourceDimensions: { width: decoded.width, height: decoded.height },
          usedSidecarManifest: Boolean(sidecar),
          opaqueTileCount: opaqueCount,
          blockedTileCount: blockedCount,
          walkableTileCount,
          ...(warnings.length > 0 ? { warnings } : {}),
          ...(sidecar?.prefabs ? {
            prefabs: sidecar.prefabs.map((p) => {
              const sem = defaultSemanticName(p);
              return {
                id: p.id,
                name: sem.name,
                category: sem.category,
                description: p.description,
                layerName: p.layerName,
                blocked: p.blocked,
                cell: p.cell,
                rawTileIds: p.tileIds.map((row) => row.map((localIdx) => baseTileId + localIdx)),
                occurrenceCount: p.occurrenceCount
              };
            })
          } : {}),
          ...(sidecar?.placements ? { placements: sidecar.placements } : {}),
          operation
        };
      }
    },
    {
      name: `${NAMESPACE}.listPrefabs`,
      owner: 'rmva-support',
      scope: 'project',
      majorVersion: 1,
      effect: 'read',
      audited: false,
      audience: 'readers',
      description:
        'List the semantic prefab catalog from the .tileset.json sidecar bound to a Database -> Tilesets slot (A5/B/C/D/E), including semantic name, category, footprint (w x h), blocked status, and occurrence count, so artists can compose maps by prefab name without handling raw tile IDs.',
      inputSchema: {
        type: 'object',
        properties: {
          tilesetId: { type: 'string', minLength: 1, maxLength: 32 },
          slot: { type: 'string', enum: ['A5', 'B', 'C', 'D', 'E'] },
          category: { type: 'string', minLength: 1, maxLength: 64 },
          offset: { type: 'integer', minimum: 0 },
          limit: { type: 'integer', minimum: 1, maximum: 200 }
        },
        required: ['tilesetId', 'slot'],
        additionalProperties: false
      },
      async invoke(args, context) {
        assertCurrent(context);
        const tilesetId = String(args.tilesetId);
        if (!isNormalSlot(args.slot)) throw new Error('Invalid RMVA tileset slot; expected A5, B, C, D, or E');
        const row = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
        if (!row) throw new Error(`Tileset row ${tilesetId} does not exist`);
        const { sheetName, baseTileId } = resolveSheetForSlot(row, args.slot);
        const rmvaRoot = await resolveRmvaProjectRoot(projectPath);
        const sidecar = (await tryReadTilesetSidecar(rmvaRoot, sheetName))?.data ?? null;
        if (!sidecar?.prefabs) {
          return { tilesetId, slot: args.slot, sheetName, hasSidecar: false, prefabs: [], placementCount: 0 };
        }
        const categoryFilter = typeof args.category === 'string' && args.category.trim() ? args.category.trim().toLowerCase() : undefined;
        const offset = typeof args.offset === 'number' && Number.isSafeInteger(args.offset) && args.offset >= 0 ? args.offset : 0;
        const limit = typeof args.limit === 'number' && Number.isSafeInteger(args.limit) && args.limit >= 1 ? Math.min(200, args.limit) : 60;
        const mapped = sidecar.prefabs.map((p) => {
          const sem = defaultSemanticName(p);
          return {
            id: p.id,
            name: sem.name,
            category: sem.category,
            description: p.description ?? '',
            layerIndex: p.layerIndex ?? 0,
            layerName: p.layerName,
            blocked: p.blocked,
            footprint: { w: p.cell.w, h: p.cell.h },
            occurrenceCount: p.occurrenceCount
          };
        });
        const filtered = categoryFilter
          ? mapped.filter((p) => p.category.toLowerCase() === categoryFilter)
          : mapped;
        const page = filtered.slice(offset, offset + limit);
        return {
          tilesetId,
          slot: args.slot,
          sheetName,
          baseTileId,
          hasSidecar: true,
          placementCount: sidecar.placements?.length ?? 0,
          totalMatching: filtered.length,
          ...(offset + page.length < filtered.length ? { nextOffset: offset + page.length } : {}),
          prefabs: page
        };
      }
    },
    {
      name: `${NAMESPACE}.stampLayout`,
      owner: 'rmva-support',
      scope: 'project',
      majorVersion: 1,
      effect: 'edit',
      audited: true,
      audience: 'specialist',
      persistence: 'draftApplied',
      batchPlan: 'allow',
      codeModeOnly: true,
      description:
        'Deterministically stamp the full original scene layout from bound A5 (floor) and/or B/C/D/E (compact object) tileset sidecars onto a map in one atomic operation. Optionally clears existing layers first and protects specified walkable cells (e.g. playerStart) from blocked objects. Requires expectedRevision from map.tiles.read (NOT map.read or rmva-support.map.authoring.read).',
      inputSchema: {
        type: 'object',
        properties: {
          mapId: { type: 'string', minLength: 1 },
          floorSlot: { type: 'string', enum: ['A5', 'B', 'C', 'D', 'E'] },
          objectSlot: { type: 'string', enum: ['B', 'C', 'D', 'E'] },
          clearExisting: { type: 'boolean' },
          clearParallax: { type: 'boolean' },
          keepClearCells: {
            type: 'array',
            items: {
              type: 'object',
              properties: { x: { type: 'integer', minimum: 0 }, y: { type: 'integer', minimum: 0 } },
              required: ['x', 'y'],
              additionalProperties: false
            }
          },
          expectedRevision: { type: 'string', minLength: 1 },
          operationId: { type: 'string' }
        },
        required: ['mapId', 'expectedRevision'],
        additionalProperties: false
      },
      async invoke(args, context) {
        assertCurrent(context);
        const mapId = String(args.mapId);
        const map = project.maps[mapId];
        if (!map) throw new Error(`Map ${mapId} does not exist`);
        const tilesetId = String((map as { tilesetId?: number | string }).tilesetId ?? '1');
        const row = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
        if (!row) throw new Error(`Tileset ${tilesetId} referenced by map ${mapId} does not exist`);

        const rmvaRoot = await resolveRmvaProjectRoot(projectPath);
        const floorSlot = isNormalSlot(args.floorSlot) ? args.floorSlot : undefined;
        const objectSlot = (args.objectSlot === 'B' || args.objectSlot === 'C' || args.objectSlot === 'D' || args.objectSlot === 'E')
          ? args.objectSlot
          : undefined;
        if (!floorSlot && !objectSlot) {
          throw new Error('Provide at least one of floorSlot or objectSlot');
        }

        const floorSpec = floorSlot ? resolveSheetForSlot(row, floorSlot) : null;
        const floorSidecar = floorSpec ? (await tryReadTilesetSidecar(rmvaRoot, floorSpec.sheetName))?.data ?? null : null;
        const objectSpec = objectSlot ? resolveSheetForSlot(row, objectSlot) : null;
        const objectSidecar = objectSpec ? (await tryReadTilesetSidecar(rmvaRoot, objectSpec.sheetName))?.data ?? null : null;

        const protectedSet = new Set<string>();
        if (Array.isArray(args.keepClearCells)) {
          for (const pt of args.keepClearCells as { x: number; y: number }[]) {
            protectedSet.add(`${pt.x},${pt.y}`);
          }
        }

        const clearExisting = args.clearExisting !== false;
        const clearParallax = args.clearParallax === true;
        const api = useEditorApi();
        const { operationId, ...request } = args;

        let floorStamped = 0;
        let objectPlacementsStamped = 0;
        let objectCellsStamped = 0;
        let skippedProtected = 0;

        const operation = await runEditOperation(projectPath, {
          operationId,
          tool: `${NAMESPACE}.stampLayout`,
          request,
          context,
          prepare: async () => {
            assertCurrent(context);
            const currentRev = await contentRevision(map);
            if (args.expectedRevision !== currentRev) {
              throw new Error(`Map revision changed (expected ${currentRev.slice(0, 12)}... from map.tiles.read, got ${String(args.expectedRevision).slice(0, 12)}...). Call map.tiles.read({ mapId: "${mapId}" }) — NOT map.read or rmva-support.map.authoring.read — to get the exact tile-layer revision.`);
            }
            const nextLayers = map.layers.map((layer) => ({
              ...layer,
              data: layer.data.map((r) => (clearExisting ? r.map(() => 0) : [...r]))
            }));
            const setCell = (z: number, x: number, y: number, tileId: number): void => {
              if (z < 0 || z >= nextLayers.length) return;
              if (y < 0 || y >= map.height || x < 0 || x >= map.width) return;
              const targetRow = nextLayers[z]?.data[y];
              if (targetRow) targetRow[x] = tileId;
            };

            // 1. Stamp floor onto z=0 using floor sidecar placements (or fallback to first valid tile)
            if (floorSpec) {
              if (floorSidecar?.prefabs && floorSidecar?.placements && floorSidecar.placements.length > 0) {
                const byId = new Map(floorSidecar.prefabs.map((p) => [p.id, p]));
                for (const pl of floorSidecar.placements) {
                  const pf = byId.get(pl.prefabId);
                  if (!pf) continue;
                  for (let dy = 0; dy < pf.tileIds.length; dy++) {
                    const rowIds = pf.tileIds[dy] ?? [];
                    for (let dx = 0; dx < rowIds.length; dx++) {
                      const localIdx = rowIds[dx] ?? 0;
                      const rawId = floorSpec.baseTileId + localIdx;
                      if (rawId === 0) continue;
                      setCell(0, pl.sourceCell.x + dx, pl.sourceCell.y + dy, rawId);
                      floorStamped += 1;
                    }
                  }
                }
              } else {
                const fallbackId = floorSpec.baseTileId === 0 ? 1 : floorSpec.baseTileId;
                for (let y = 0; y < map.height; y++) {
                  for (let x = 0; x < map.width; x++) {
                    setCell(0, x, y, fallbackId);
                    floorStamped += 1;
                  }
                }
              }
            }

            // 2. Stamp object placements onto z=1 (walls / layerIndex 0) and z=2 (furniture + props / layerIndex >= 1)
            if (objectSpec && objectSidecar?.prefabs && objectSidecar?.placements) {
              const byId = new Map(objectSidecar.prefabs.map((p) => [p.id, p]));
              const ordered = [...objectSidecar.placements].sort((a, b) => (a.layerIndex ?? 0) - (b.layerIndex ?? 0));
              for (const pl of ordered) {
                const pf = byId.get(pl.prefabId);
                if (!pf) continue;
                const targetZ = (pl.layerIndex ?? pf.layerIndex ?? 0) === 0 ? 1 : 2;
                let anyCell = false;
                for (let dy = 0; dy < pf.tileIds.length; dy++) {
                  const rowIds = pf.tileIds[dy] ?? [];
                  for (let dx = 0; dx < rowIds.length; dx++) {
                    const localIdx = rowIds[dx] ?? 0;
                    if (localIdx === 0) continue;
                    const tx = pl.sourceCell.x + dx;
                    const ty = pl.sourceCell.y + dy;
                    if (protectedSet.has(`${tx},${ty}`)) {
                      skippedProtected += 1;
                      continue;
                    }
                    setCell(targetZ, tx, ty, objectSpec.baseTileId + localIdx);
                    objectCellsStamped += 1;
                    anyCell = true;
                  }
                }
                if (anyCell) objectPlacementsStamped += 1;
              }
            }

            const nextMap = {
              ...map,
              layers: nextLayers,
              ...(clearParallax ? { parallaxName: '', parallaxShow: false } : {})
            };
            const afterRev = await contentRevision(nextMap);
            return {
              objectRef: { projectId: canonicalProjectIdentity(projectPath), kind: 'map', id: mapId },
              before: { revision: currentRev, fields: { layers: map.layers } },
              after: { revision: afterRev, fields: { layers: nextLayers } },
              persistence: 'memory',
              read: async () => {
                const cur = project.maps[mapId];
                return cur ? { revision: await contentRevision(cur), fields: { layers: cur.layers } } : null;
              },
              apply: () => {
                assertCurrent(context);
                for (let z = 0; z < nextLayers.length; z++) {
                  const layerData = nextLayers[z]?.data ?? [];
                  for (let y = 0; y < layerData.length; y++) {
                    const rowData = layerData[y] ?? [];
                    for (let x = 0; x < rowData.length; x++) {
                      api.setTile(mapId, x, y, z, rowData[x] ?? 0);
                    }
                  }
                }
                if (clearParallax) {
                  const m = project.maps[mapId] as { parallaxName?: string; parallaxShow?: boolean } | undefined;
                  if (m) {
                    m.parallaxName = '';
                    m.parallaxShow = false;
                  }
                }
                projectStore.bumpResourceVersion();
              }
            };
          }
        });

        return {
          status: 'applied',
          mapId,
          tilesetId,
          floorSlot: floorSlot ?? null,
          objectSlot: objectSlot ?? null,
          floorCellsStamped: floorStamped,
          objectPlacementsStamped,
          objectCellsStamped,
          skippedProtectedCells: skippedProtected,
          operation: {
            operationId: operation.operationId,
            tool: operation.tool,
            state: operation.state,
            persistence: operation.persistence,
            beforeRevision: operation.before.revision,
            afterRevision: operation.after.revision
          }
        };
      }
    },
    {
      name: `${NAMESPACE}.stampPrefab`,
      owner: 'rmva-support',
      scope: 'project',
      majorVersion: 1,
      effect: 'edit',
      audited: true,
      audience: 'specialist',
      persistence: 'draftApplied',
      batchPlan: 'allow',
      codeModeOnly: true,
      description:
        'Place one or more semantic prefabs (by prefab id or semantic name from .tileset.json) onto a map at target (x, y, layer) coordinates without needing raw tile IDs. Also supports filling a rectangle with a 1x1 floor prefab. Requires expectedRevision from map.tiles.read (NOT map.read or rmva-support.map.authoring.read).',
      inputSchema: {
        type: 'object',
        properties: {
          mapId: { type: 'string', minLength: 1 },
          slot: { type: 'string', enum: ['A5', 'B', 'C', 'D', 'E'] },
          stamps: {
            type: 'array',
            minItems: 1,
            maxItems: 128,
            items: {
              type: 'object',
              properties: {
                prefab: { type: 'string', minLength: 1 },
                x: { type: 'integer', minimum: 0 },
                y: { type: 'integer', minimum: 0 },
                layer: { type: 'integer', minimum: 0, maximum: 2 },
                fillWidth: { type: 'integer', minimum: 1, maximum: 64 },
                fillHeight: { type: 'integer', minimum: 1, maximum: 64 }
              },
              required: ['prefab', 'x', 'y'],
              additionalProperties: false
            }
          },
          expectedRevision: { type: 'string', minLength: 1 },
          operationId: { type: 'string' }
        },
        required: ['mapId', 'slot', 'stamps', 'expectedRevision'],
        additionalProperties: false
      },
      async invoke(args, context) {
        assertCurrent(context);
        const mapId = String(args.mapId);
        const map = project.maps[mapId];
        if (!map) throw new Error(`Map ${mapId} does not exist`);
        if (!isNormalSlot(args.slot)) throw new Error('Invalid RMVA tileset slot; expected A5, B, C, D, or E');
        const tilesetId = String((map as { tilesetId?: number | string }).tilesetId ?? '1');
        const row = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
        if (!row) throw new Error(`Tileset ${tilesetId} referenced by map ${mapId} does not exist`);

        const { sheetName, baseTileId } = resolveSheetForSlot(row, args.slot);
        const rmvaRoot = await resolveRmvaProjectRoot(projectPath);
        const sidecar = (await tryReadTilesetSidecar(rmvaRoot, sheetName))?.data ?? null;
        if (!sidecar?.prefabs?.length) {
          throw new Error(`No .tileset.json prefab catalog found for ${sheetName} in slot ${args.slot}`);
        }

        const stamps = args.stamps as readonly {
          prefab: string;
          x: number;
          y: number;
          layer?: number;
          fillWidth?: number;
          fillHeight?: number;
        }[];

        const findPrefab = (query: string): TilesetPackSidecarPrefab => {
          const q = query.trim().toLowerCase();
          const hit = sidecar.prefabs?.find((p) => {
            const sem = defaultSemanticName(p);
            return p.id.toLowerCase() === q || sem.name.toLowerCase() === q;
          });
          if (!hit) throw new Error(`Prefab "${query}" not found in ${sheetName} sidecar`);
          return hit;
        };

        const api = useEditorApi();
        const { operationId, ...request } = args;
        let cellsWritten = 0;

        const operation = await runEditOperation(projectPath, {
          operationId,
          tool: `${NAMESPACE}.stampPrefab`,
          request,
          context,
          prepare: async () => {
            assertCurrent(context);
            const currentRev = await contentRevision(map);
            if (args.expectedRevision !== currentRev) {
              throw new Error(`Map revision changed (expected ${currentRev.slice(0, 12)}... from map.tiles.read, got ${String(args.expectedRevision).slice(0, 12)}...). Call map.tiles.read({ mapId: "${mapId}" }) — NOT map.read or rmva-support.map.authoring.read — to get the exact tile-layer revision.`);
            }
            const nextLayers = map.layers.map((layer) => ({
              ...layer,
              data: layer.data.map((r) => [...r])
            }));
            const setCell = (z: number, x: number, y: number, tileId: number): void => {
              if (z < 0 || z >= nextLayers.length) return;
              if (y < 0 || y >= map.height || x < 0 || x >= map.width) return;
              const targetRow = nextLayers[z]?.data[y];
              if (targetRow) {
                targetRow[x] = tileId;
                cellsWritten += 1;
              }
            };

            for (const stamp of stamps) {
              const pf = findPrefab(stamp.prefab);
              const defaultLayer = args.slot === 'A5' ? 0 : ((pf.layerIndex ?? 0) === 0 ? 1 : 2);
              const z = stamp.layer ?? defaultLayer;
              const repeatW = stamp.fillWidth ?? 1;
              const repeatH = stamp.fillHeight ?? 1;
              const pw = pf.tileIds[0]?.length ?? 1;
              const ph = pf.tileIds.length;
              for (let ry = 0; ry < repeatH; ry += ph) {
                for (let rx = 0; rx < repeatW; rx += pw) {
                  for (let dy = 0; dy < ph; dy++) {
                    const rowIds = pf.tileIds[dy] ?? [];
                    for (let dx = 0; dx < rowIds.length; dx++) {
                      const localIdx = rowIds[dx] ?? 0;
                      const rawId = baseTileId + localIdx;
                      if (rawId === 0) continue;
                      setCell(z, stamp.x + rx + dx, stamp.y + ry + dy, rawId);
                    }
                  }
                }
              }
            }

            const nextMap = { ...map, layers: nextLayers };
            const afterRev = await contentRevision(nextMap);
            return {
              objectRef: { projectId: canonicalProjectIdentity(projectPath), kind: 'map', id: mapId },
              before: { revision: currentRev, fields: { layers: map.layers } },
              after: { revision: afterRev, fields: { layers: nextLayers } },
              persistence: 'memory',
              read: async () => {
                const cur = project.maps[mapId];
                return cur ? { revision: await contentRevision(cur), fields: { layers: cur.layers } } : null;
              },
              apply: () => {
                assertCurrent(context);
                for (let z = 0; z < nextLayers.length; z++) {
                  const layerData = nextLayers[z]?.data ?? [];
                  for (let y = 0; y < layerData.length; y++) {
                    const rowData = layerData[y] ?? [];
                    for (let x = 0; x < rowData.length; x++) {
                      api.setTile(mapId, x, y, z, rowData[x] ?? 0);
                    }
                  }
                }
                projectStore.bumpResourceVersion();
              }
            };
          }
        });

        return {
          status: 'applied',
          mapId,
          slot: args.slot,
          sheetName,
          stampsApplied: stamps.length,
          cellsWritten,
          operation: {
            operationId: operation.operationId,
            tool: operation.tool,
            state: operation.state,
            persistence: operation.persistence,
            beforeRevision: operation.before.revision,
            afterRevision: operation.after.revision
          }
        };
      }
    },
    {
      name: `${NAMESPACE}.labelPrefabs`,
      owner: 'rmva-support',
      scope: 'project',
      majorVersion: 1,
      effect: 'edit',
      audited: true,
      audience: 'specialist',
      persistence: 'projectCommitted',
      description:
        'Assign human-readable semantic names, categories (floor/wall/furniture/prop/door/window), and short descriptions to prefabs in a bound tileset .tileset.json sidecar so artists can reuse the sheet across new maps by semantic name via rmva-support.tileset.stampPrefab.',
      inputSchema: {
        type: 'object',
        properties: {
          tilesetId: { type: 'string', minLength: 1, maxLength: 32 },
          slot: { type: 'string', enum: ['A5', 'B', 'C', 'D', 'E'] },
          labels: {
            type: 'array',
            minItems: 1,
            maxItems: 128,
            items: {
              type: 'object',
              properties: {
                prefabId: { type: 'string', minLength: 1 },
                name: { type: 'string', minLength: 1, maxLength: 64 },
                category: { type: 'string', minLength: 1, maxLength: 32 },
                description: { type: 'string', maxLength: 160 }
              },
              required: ['prefabId', 'name'],
              additionalProperties: false
            }
          }
        },
        required: ['tilesetId', 'slot', 'labels'],
        additionalProperties: false
      },
      async invoke(args, context) {
        assertCurrent(context);
        const tilesetId = String(args.tilesetId);
        if (!isNormalSlot(args.slot)) throw new Error('Invalid RMVA tileset slot; expected A5, B, C, D, or E');
        const row = database.getRow('tilesets', tilesetId) as TilesetRowLike | undefined;
        if (!row) throw new Error(`Tileset row ${tilesetId} does not exist`);
        const { sheetName } = resolveSheetForSlot(row, args.slot);
        const rmvaRoot = await resolveRmvaProjectRoot(projectPath);
        const sidecarFile = await tryReadTilesetSidecar(rmvaRoot, sheetName);
        if (!sidecarFile?.data.prefabs?.length) {
          throw new Error(`No .tileset.json sidecar found for ${sheetName}`);
        }
        const labelMap = new Map(
          (args.labels as readonly { prefabId: string; name: string; category?: string; description?: string }[]).map(
            (entry) => [entry.prefabId, entry]
          )
        );
        let updatedCount = 0;
        const nextPrefabs = sidecarFile.data.prefabs.map((p) => {
          const patch = labelMap.get(p.id);
          if (!patch) return p;
          updatedCount += 1;
          return {
            ...p,
            name: patch.name.trim(),
            ...(patch.category ? { category: patch.category.trim() } : {}),
            ...(patch.description !== undefined ? { description: patch.description.trim() } : {})
          };
        });
        const nextData: TilesetPackSidecar = { ...sidecarFile.data, prefabs: nextPrefabs };
        await writeSidecarAtomic(projectPath, sidecarFile.path, nextData);
        return {
          status: 'updated',
          tilesetId,
          slot: args.slot,
          sheetName,
          sidecarPath: sidecarFile.path,
          updatedCount,
          totalPrefabs: nextPrefabs.length
        };
      }
    }
  ];
}
