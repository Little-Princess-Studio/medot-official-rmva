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
 * Game.ini disables external RTP and `null` is returned. Missing local images
 * do not change that declaration. When a declared RTP cannot be found, choose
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

export type RmvaRtpDetection =
  | { readonly kind: 'found'; readonly rtpPath: string; readonly rtpName: string }
  | { readonly kind: 'missing'; readonly rtpName: string }
  | { readonly kind: 'self-contained' };

export type RmvaRtpValidation =
  | { readonly valid: true; readonly rtpPath: string }
  | { readonly valid: false; readonly reason: 'empty' | 'invalid' };

class RmvaRtpError extends Error {
  readonly name = 'RmvaRtpError';
  constructor(
    readonly code: 'cancelled' | 'invalid',
    message: string
  ) {
    super(message);
  }
}

/** True when `<root>/Graphics/Tilesets` exists and holds at least one image. */
async function hasTilesetImages(root: string): Promise<boolean> {
  try {
    const entries = await readDir(normalizePath(joinPaths(root, 'Graphics', 'Tilesets')));
    return entries.some(
      (entry) => entry.isFile && typeof entry.name === 'string' && IMAGE_FILE.test(entry.name)
    );
  } catch { // no-excuse-ok: catch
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
    return { kind: 'empty' };
  } catch { // no-excuse-ok: catch
    return { kind: 'default' };
  }
}

/** Registry lookup plus the same folder validation applied to a manual pick. */
async function detectInstalledRtp(name: string): Promise<string | null> {
  try {
    const detected = normalizePath((await detectRtpPath(name)).trim());
    if (detected.length === 0) return null;
    return (await hasTilesetImages(detected)) ? detected : null;
  } catch { // no-excuse-ok: catch
    return null;
  }
}

/** Validate a user-entered or selected RTP folder without opening any dialog. */
export async function validateRmvaRtpPath(candidatePath: string): Promise<RmvaRtpValidation> {
  const trimmed = candidatePath.trim();
  if (trimmed.length === 0) {
    return { valid: false, reason: 'empty' };
  }
  const normalized = normalizePath(trimmed);
  if (!(await hasTilesetImages(normalized))) {
    return { valid: false, reason: 'invalid' };
  }
  return { valid: true, rtpPath: normalized };
}

/** An empty RTP declaration disables external assets, even when local assets are missing. */
export async function isSelfContainedRmvaProject(sourceProjectPath: string): Promise<boolean> {
  const normalized = normalizePath(sourceProjectPath.trim());
  if (normalized.length === 0) return false;
  const declared = await readGameIniRtp(normalized);
  return declared.kind === 'empty';
}

/** Apply the native game's RTP declaration to the editor's configured installation path. */
export async function resolveProjectRtpPath(sourceProjectPath: string, configuredPath: string): Promise<string> {
  return await isSelfContainedRmvaProject(sourceProjectPath) ? '' : normalizePath(configuredPath.trim());
}

/** Detect RMVA RTP requirements and installed path without opening a directory dialog. */
export async function detectRmvaRtp(sourceProjectPath?: string): Promise<RmvaRtpDetection> {
  if (sourceProjectPath === undefined) {
    const rtpPath = await detectInstalledRtp(DEFAULT_RTP_NAME);
    return rtpPath !== null
      ? { kind: 'found', rtpPath, rtpName: DEFAULT_RTP_NAME }
      : { kind: 'missing', rtpName: DEFAULT_RTP_NAME };
  }

  const normalizedSource = normalizePath(sourceProjectPath.trim());
  if (await isSelfContainedRmvaProject(normalizedSource)) {
    return { kind: 'self-contained' };
  }

  const declared = await readGameIniRtp(normalizedSource);
  const rtpName = declared.kind === 'named' ? declared.name : DEFAULT_RTP_NAME;
  const rtpPath = await detectInstalledRtp(rtpName);
  return rtpPath !== null
    ? { kind: 'found', rtpPath, rtpName }
    : { kind: 'missing', rtpName };
}

/** Open the native directory dialog once and return the normalized choice, or `null` if cancelled. */
export async function browseRmvaRtpDirectory(): Promise<string | null> {
  const selected = await openDirectoryDialog(RTP_SELECTION_TITLE);
  if (selected === null || selected.trim().length === 0) return null;
  return normalizePath(selected.trim());
}

/** Ask for the RTP folder; a cancelled or invalid pick aborts creation. */
async function promptForRtp(): Promise<string> {
  const selected = await browseRmvaRtpDirectory();
  if (selected === null) throw new RmvaRtpError('cancelled', RTP_CANCELLED);
  const validation = await validateRmvaRtpPath(selected);
  if (!validation.valid) throw new RmvaRtpError('invalid', RTP_INVALID);
  return validation.rtpPath;
}

function assertNever(value: never): never {
  throw new Error(`Unexpected RTP detection state: ${JSON.stringify(value)}`);
}

export async function setupRmvaRtp(sourceProjectPath?: string): Promise<string | null> {
  const detection = await detectRmvaRtp(sourceProjectPath);
  switch (detection.kind) {
    case 'self-contained':
      return null;
    case 'found':
      return detection.rtpPath;
    case 'missing':
      return promptForRtp();
    default:
      return assertNever(detection);
  }
}
