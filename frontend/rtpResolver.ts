import { invoke } from '@tauri-apps/api/core';
import { readTextFile, exists } from '@tauri-apps/plugin-fs';
import { joinPaths, normalizePath } from '../../utils/path';

/**
 * Resolve the read-only RTP graphics root for an RMVA source project.
 *
 * RPG Maker VX Ace projects declare which RTP they use in `Game.ini`
 * (`RTP=RPGVXAce`). The actual install directory is recorded in the Windows
 * registry by the RTP installer; the native `detect_rmva_rtp_path` command
 * reads it. We parse the RTP name from Game.ini (defaulting to the standard
 * "RPGVXAce") and ask the backend to resolve it to an absolute path.
 *
 * Returns the absolute RTP directory, or `null` when no RTP is declared/installed
 * (e.g. a self-contained project that ships its own Graphics).
 */

async function readRtpNameFromGameIni(sourceProjectPath: string): Promise<string> {
  const iniPath = normalizePath(joinPaths(sourceProjectPath, 'Game.ini'));
  try {
    if (!(await exists(iniPath))) {
      return 'RPGVXAce';
    }
    const text = await readTextFile(iniPath);
    // Game.ini is a simple INI; look for `RTP=<name>` under [Game].
    const match = text.match(/^\s*RTP\s*=\s*(.+?)\s*$/im);
    const name = match?.[1]?.trim();
    return name && name.length > 0 ? name : 'RPGVXAce';
  } catch {
    return 'RPGVXAce';
  }
}

export async function resolveRtpPath(sourceProjectPath: string): Promise<string | null> {
  const rtpName = await readRtpNameFromGameIni(sourceProjectPath);
  try {
    const path = await invoke<string>('detect_rmva_rtp_path', { rtpName });
    const normalized = normalizePath(path);
    return normalized.length > 0 ? normalized : null;
  } catch {
    // No RTP installed / not on Windows — caller degrades gracefully.
    return null;
  }
}
