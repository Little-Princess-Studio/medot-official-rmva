import { readDir } from '@tauri-apps/plugin-fs';
import { getFileUrl } from '../../services/fsSystem';
import { joinPaths, normalizePath } from '../../utils/path';

/**
 * Resolve RPG Maker VX Ace tileset image names to loadable asset URLs.
 *
 * A `RPG::Tileset` carries `@tileset_names` = 9 basenames (without extension)
 * ordered [A1, A2, A3, A4, A5, B, C, D, E]. The actual PNGs live either in the
 * project's own `Graphics/Tilesets/` (self-contained projects) or, far more
 * commonly, in the shared read-only RTP at `<rtpPath>/Graphics/Tilesets/`.
 *
 * This builds a one-time basename->absolute-path index over both roots (project
 * first so it can override RTP), then resolves each tileset name to an
 * `asset://` URL the canvas can draw. Names are matched case-insensitively and
 * without extension. Empty slots resolve to `undefined`.
 */

const IMAGE_EXT_PATTERN = /\.(png|jpg|jpeg|webp)$/i;

export type TilesetImageIndex = Map<string, string>;

interface FsEntry {
  name?: string;
  isFile?: boolean;
  isDirectory?: boolean;
}

function stripExt(name: string): string {
  return name.replace(IMAGE_EXT_PATTERN, '').toLowerCase();
}

async function indexDirectory(dir: string, index: TilesetImageIndex): Promise<void> {
  if (!dir) return;
  let entries: FsEntry[];
  try {
    entries = (await readDir(normalizePath(dir))) as FsEntry[];
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile || !entry.name || !IMAGE_EXT_PATTERN.test(entry.name)) continue;
    const key = stripExt(entry.name);
    // Don't overwrite: first root indexed (project) wins over later (RTP).
    if (!index.has(key)) {
      index.set(key, normalizePath(joinPaths(dir, entry.name)));
    }
  }
}

/**
 * Build a basename->absolute-path index of tileset images. `projectTilesetsDir`
 * (the project's own Graphics) is indexed first so it overrides RTP; then the
 * RTP `Graphics/Tilesets` is indexed. Both are flat directory scans.
 */
export async function buildTilesetImageIndex(
  projectTilesetsDir: string,
  rtpPath: string | undefined
): Promise<TilesetImageIndex> {
  const index: TilesetImageIndex = new Map();
  // Project Graphics may hold the tileset PNGs directly, or under a Tilesets subdir.
  await indexDirectory(projectTilesetsDir, index);
  await indexDirectory(joinPaths(projectTilesetsDir, 'Tilesets'), index);
  if (rtpPath) {
    await indexDirectory(joinPaths(rtpPath, 'Graphics', 'Tilesets'), index);
  }
  return index;
}

/**
 * Resolve a tileset's 9-slot `@tileset_names` to an array of 9 asset URLs (or
 * undefined for empty/missing slots), ordered [A1,A2,A3,A4,A5,B,C,D,E] — exactly
 * the sheet-slot order the autotile renderer expects.
 */
export function resolveTilesetSheetUrls(
  tilesetNames: readonly unknown[],
  index: TilesetImageIndex
): (string | undefined)[] {
  const urls: (string | undefined)[] = new Array(9).fill(undefined);
  for (let slot = 0; slot < 9; slot++) {
    const name = tilesetNames[slot];
    if (typeof name !== 'string' || name.length === 0) continue;
    const absPath = index.get(name.toLowerCase());
    if (absPath) {
      urls[slot] = getFileUrl(absPath);
    }
  }
  return urls;
}
