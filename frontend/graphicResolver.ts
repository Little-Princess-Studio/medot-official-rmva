import { readDir } from '@tauri-apps/plugin-fs';
import { getFileUrl } from '@core/services/fsSystem';
import { joinPaths, normalizePath } from '@core/utils/path';

/**
 * Generic RPG Maker VX Ace graphics resolver.
 *
 * Generalizes the tileset-specific {@link ./tilesetResolver} pattern to ANY
 * `Graphics/<subfolder>` (System, Animations, Characters, Faces, ...). RMVA
 * data stores graphics by basename only (no extension, no folder); the actual
 * PNG lives either in the project's own `Graphics/<subfolder>/` (self-contained
 * projects) or, far more commonly, in the shared read-only RTP at
 * `<rtpPath>/Graphics/<subfolder>/`. Project is indexed first so it overrides
 * RTP. Names match case-insensitively and without extension.
 *
 * Note: the project Graphics root passed in is `assetConfig.tilesetsDir`, which
 * points at `<project>/RMProject/Graphics` (the Graphics root, NOT a subfolder).
 */

const IMAGE_EXT_PATTERN = /\.(png|jpg|jpeg|webp)$/i;

export type GraphicIndex = Map<string, string>;

interface FsEntry {
  name?: string;
  isFile?: boolean;
  isDirectory?: boolean;
}

function stripExt(name: string): string {
  return name.replace(IMAGE_EXT_PATTERN, '');
}

async function readImageEntries(dir: string): Promise<FsEntry[]> {
  if (!dir) return [];
  try {
    const entries = (await readDir(normalizePath(dir))) as FsEntry[];
    return entries.filter((e) => e.isFile && e.name !== undefined && IMAGE_EXT_PATTERN.test(e.name));
  } catch {
    return [];
  }
}

/** The candidate directories for a Graphics subfolder, project-first. */
function candidateDirs(subfolder: string, projectGraphicsDir: string, rtpPath: string | undefined): string[] {
  const dirs: string[] = [];
  if (projectGraphicsDir) {
    dirs.push(joinPaths(projectGraphicsDir, subfolder));
  }
  if (rtpPath) {
    dirs.push(joinPaths(rtpPath, 'Graphics', subfolder));
  }
  return dirs;
}

/**
 * Build a basename(lowercase)->absolute-path index for a Graphics subfolder.
 * Project entries are inserted first and win over later RTP entries.
 */
export async function buildGraphicIndex(
  subfolder: string,
  projectGraphicsDir: string,
  rtpPath: string | undefined
): Promise<GraphicIndex> {
  const index: GraphicIndex = new Map();
  for (const dir of candidateDirs(subfolder, projectGraphicsDir, rtpPath)) {
    const entries = await readImageEntries(dir);
    for (const entry of entries) {
      if (entry.name === undefined) continue;
      const key = stripExt(entry.name).toLowerCase();
      if (!index.has(key)) {
        index.set(key, normalizePath(joinPaths(dir, entry.name)));
      }
    }
  }
  return index;
}

/**
 * Resolve a single graphic basename to a loadable `asset://` URL, scanning the
 * project subfolder then RTP. Returns `undefined` for an empty name or a name
 * that exists in neither root.
 */
export async function resolveGraphicUrl(
  name: string,
  subfolder: string,
  projectGraphicsDir: string,
  rtpPath: string | undefined
): Promise<string | undefined> {
  if (typeof name !== 'string' || name.length === 0) return undefined;
  const index = await buildGraphicIndex(subfolder, projectGraphicsDir, rtpPath);
  const absPath = index.get(name.toLowerCase());
  return absPath ? getFileUrl(absPath) : undefined;
}

/**
 * List every available graphic basename (no extension) in a Graphics subfolder,
 * merged across project + RTP, de-duplicated and sorted. For asset pickers.
 */
export async function listGraphicNames(
  subfolder: string,
  projectGraphicsDir: string,
  rtpPath: string | undefined
): Promise<string[]> {
  const index = await buildGraphicIndex(subfolder, projectGraphicsDir, rtpPath);
  const seen = new Map<string, string>();
  for (const absPath of index.values()) {
    const file = absPath.split(/[\\/]/).pop() ?? '';
    const display = stripExt(file);
    const key = display.toLowerCase();
    if (!seen.has(key)) seen.set(key, display);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * Candidate absolute paths for `Graphics/System/IconSet.png`, project-first
 * then RTP. The IconWidget tries each in order (project override, then RTP) by
 * loading and falling back on error.
 */
export function iconSetCandidatePaths(projectGraphicsDir: string, rtpPath: string | undefined): string[] {
  const paths: string[] = [];
  if (projectGraphicsDir) {
    paths.push(normalizePath(joinPaths(projectGraphicsDir, 'System', 'IconSet.png')));
  }
  if (rtpPath) {
    paths.push(normalizePath(joinPaths(rtpPath, 'Graphics', 'System', 'IconSet.png')));
  }
  return paths;
}

/** Convert a resolved absolute path to a browser-loadable URL. */
export function graphicPathToUrl(absPath: string): string {
  return getFileUrl(absPath);
}

/** VX Ace IconSet grid constants (verified against RTP IconSet.png = 384x936). */
export const ICON_SIZE = 24;
export const ICON_COLUMNS = 16;
