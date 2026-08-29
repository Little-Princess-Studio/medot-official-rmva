import { readDir, readFile, mkdir, exists } from '@tauri-apps/plugin-fs';
import { joinPaths, normalizePath } from '@core/utils/path';
import { safeWriteFile } from '@core/services/persistence';

/**
 * Tileset / graphics asset copy for RMVA import.
 *
 * The tileset palette (`TilesetPalette.vue` / `RmvaMapEditor.vue`) discovers
 * tilesets with a FLAT `readDir` of `assetConfig.tilesetsDir`, keeping only
 * image files. RPG Maker VX Ace stores tileset PNGs under
 * `<source>/Graphics/Tilesets/*.png` (TileA1..TileA5, TileB..TileE, plus custom
 * names). So importing must copy those images up into the (flat) target
 * graphics directory, or the palette stays empty.
 *
 * We copy every image found anywhere under the source `Graphics/` tree into the
 * target directory's top level, so the non-recursive palette scan finds them.
 */

const IMAGE_PATTERN = /\.(png|jpg|jpeg|webp|svg)$/i;

interface FsEntry {
  name?: string;
  isFile?: boolean;
  isDirectory?: boolean;
}

function parentDirectory(path: string): string {
  const separatorIndex = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return separatorIndex < 0 ? '' : path.slice(0, separatorIndex);
}

async function copyFileBytes(sourceFile: string, targetFile: string, allowedRoot: string): Promise<void> {
  const bytes = await readFile(sourceFile);
  const directory = parentDirectory(targetFile);
  if (directory) {
    await mkdir(directory, { recursive: true });
  }
  await safeWriteFile(targetFile, bytes, allowedRoot);
}

/**
 * Recursively collect every image file under `dir`, returning absolute paths.
 * Symlinks/unknown entries are skipped. Missing directories yield an empty list.
 */
async function collectImageFiles(dir: string): Promise<string[]> {
  const normalizedDir = normalizePath(dir);
  if (!(await exists(normalizedDir))) {
    return [];
  }

  const found: string[] = [];
  const stack: string[] = [normalizedDir];

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;

    let entries: FsEntry[];
    try {
      entries = (await readDir(current)) as FsEntry[];
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.name) continue;
      const childPath = normalizePath(joinPaths(current, entry.name));
      if (entry.isDirectory) {
        stack.push(childPath);
      } else if (entry.isFile && IMAGE_PATTERN.test(entry.name)) {
        found.push(childPath);
      }
    }
  }

  return found;
}

export interface TilesetCopyResult {
  copied: number;
  skipped: number;
}

/**
 * Copy all image assets from an RMVA source project's `Graphics/` tree into the
 * active project's tileset directory (flat). Later files with a name that was
 * already copied are skipped so the first (top-level) match wins deterministically.
 *
 * @param sourceProjectPath the imported RMVA project root (contains `Graphics/`)
 * @param targetTilesetsDir `assetConfig.tilesetsDir` of the active Medot project
 */
export async function copyRmvaTilesetImages(
  sourceProjectPath: string,
  targetTilesetsDir: string
): Promise<TilesetCopyResult> {
  const graphicsDir = normalizePath(joinPaths(sourceProjectPath, 'Graphics'));
  const targetDir = normalizePath(targetTilesetsDir);

  const images = await collectImageFiles(graphicsDir);
  if (images.length === 0) {
    return { copied: 0, skipped: 0 };
  }

  await mkdir(targetDir, { recursive: true });

  const usedNames = new Set<string>();
  let copied = 0;
  let skipped = 0;

  for (const sourceFile of images) {
    const baseName = sourceFile.slice(
      Math.max(sourceFile.lastIndexOf('/'), sourceFile.lastIndexOf('\\')) + 1
    );
    const key = baseName.toLowerCase();
    if (usedNames.has(key)) {
      skipped += 1;
      continue;
    }
    usedNames.add(key);

    await copyFileBytes(sourceFile, normalizePath(joinPaths(targetDir, baseName)), targetDir);
    copied += 1;
  }

  return { copied, skipped };
}
