import { exists, readDir, readTextFile } from '@tauri-apps/plugin-fs';
import { joinPaths, normalizePath } from '@core/utils/path';
import { openDirectoryDialog } from '@core/services/dialogSystem';
import { detectRtpPath } from './templateBridge';

/**
 * Resolve and validate the read-only RTP root for RMVA project creation.
 *
 * `sourceProjectPath` is the imported game folder. Omit it for a fresh game:
 * the standard "RPGVXAce" install is detected from the registry.
 *
 * Imported games keep working self-contained: an explicit empty `RTP=` line in
 * Game.ini means the game ships its own Graphics/Tilesets images, so no
 * external RTP is required and `null` is returned. When neither the registry
 * nor the imported game supplies tileset images, the user is asked to choose
 * the RTP folder; cancelling aborts creation before the caller writes anything.
 */

const DEFAULT_RTP_NAME = 'RPGVXAce';
const IMAGE_FILE = /\.(?:png|jpe?g|bmp)$/i;

const RTP_SELECTION_TITLE =
  'RPG Maker VX Ace RTP was not found. Select the RTP folder that contains Graphics/Tilesets. ' +
  '未找到 RPG Maker VX Ace RTP，请选择包含 Graphics/Tilesets 的 RTP 文件夹。';

const RTP_CANCELLED =
  'RTP selection was cancelled, so no project files were written. 已取消选择 RTP，未写入任何项目文件。';

const RTP_INVALID =
  'The selected folder is not an RPG Maker VX Ace RTP: it must contain Graphics/Tilesets with image files. ' +
  '所选文件夹不是有效的 RPG Maker VX Ace RTP：必须包含带图像文件的 Graphics/Tilesets 文件夹。';

type GameIniRtp =
  | { readonly kind: 'default' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'named'; readonly name: string };

/** True when `<root>/Graphics/Tilesets` exists and holds at least one image. */
async function hasTilesetImages(root: string): Promise<boolean> {
  try {
    const entries = await readDir(normalizePath(joinPaths(root, 'Graphics', 'Tilesets')));
    return entries.some(
      (entry) => entry.isFile && typeof entry.name === 'string' && IMAGE_FILE.test(entry.name)
    );
  } catch {
    // A missing/unreadable folder is not a usable RTP root.
    return false;
  }
}

/**
 * Parse the RTP declaration from Game.ini, one line at a time.
 *
 * `[ \t]` plus a per-line scan are deliberate: `\s` in a multiline regex can
 * consume the newline after `RTP=` and capture the next line (`Library=...`)
 * as the RTP name.
 */
async function readGameIniRtp(sourceProjectPath: string): Promise<GameIniRtp> {
  const iniPath = normalizePath(joinPaths(sourceProjectPath, 'Game.ini'));
  try {
    if (!(await exists(iniPath))) return { kind: 'default' };
    const text = await readTextFile(iniPath);
    for (const line of text.split(/\r?\n/)) {
      const match = /^[ \t]*RTP[ \t]*=(.*)$/i.exec(line);
      if (match === null) continue;
      const name = match[1].trim();
      return name.length > 0 ? { kind: 'named', name } : { kind: 'empty' };
    }
    return { kind: 'default' };
  } catch {
    return { kind: 'default' };
  }
}

/** Registry lookup plus the same folder validation applied to a manual pick. */
async function detectInstalledRtp(name: string): Promise<string | null> {
  try {
    const detected = normalizePath((await detectRtpPath(name)).trim());
    if (detected.length === 0) return null;
    return (await hasTilesetImages(detected)) ? detected : null;
  } catch {
    return null;
  }
}

/** Ask for the RTP folder; a cancelled or invalid pick aborts creation. */
async function promptForRtp(): Promise<string> {
  const selected = await openDirectoryDialog(RTP_SELECTION_TITLE);
  if (selected === null || selected.trim().length === 0) throw new Error(RTP_CANCELLED);
  const normalized = normalizePath(selected.trim());
  if (!(await hasTilesetImages(normalized))) throw new Error(RTP_INVALID);
  return normalized;
}

export async function setupRmvaRtp(sourceProjectPath?: string): Promise<string | null> {
  if (sourceProjectPath === undefined) {
    return (await detectInstalledRtp(DEFAULT_RTP_NAME)) ?? promptForRtp();
  }

  const declared = await readGameIniRtp(sourceProjectPath);
  if (declared.kind === 'empty' && (await hasTilesetImages(sourceProjectPath))) {
    return null;
  }
  const name = declared.kind === 'named' ? declared.name : DEFAULT_RTP_NAME;
  return (await detectInstalledRtp(name)) ?? promptForRtp();
}
