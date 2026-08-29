import { loadProjectJson } from '@core/services/fsSystem';
import { joinPaths, normalizePath } from '@core/utils/path';

/**
 * Reader counterpart to {@link import('./rmConf').writeRmConf}. The scaffolder
 * writes `rm_conf.json` at the RMVA project root; this loads it back so the
 * editor can resolve the read-only RTP graphics path (`rtp_path`) an RMVA
 * project depends on. Returns `null` when the file is absent or malformed so
 * callers can degrade gracefully (non-RMVA projects have no rm_conf.json).
 */
export interface RmConf {
  rtpPath: string;
  projectPath: string;
  legacyMode: boolean;
  legacyModeWidth: number;
  legacyModeHeight: number;
  cnVerRmva: boolean;
}

interface RawRmConf {
  rtp_path?: unknown;
  project_path?: unknown;
  legacy_mode?: unknown;
  legacy_mode_width?: unknown;
  legacy_mode_height?: unknown;
  cn_ver_rmva?: unknown;
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function numberField(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function boolField(value: unknown): boolean {
  return value === true;
}

export async function readRmConf(projectPath: string): Promise<RmConf | null> {
  const path = normalizePath(joinPaths(projectPath, 'rm_conf.json'));
  try {
    const text = await loadProjectJson(path);
    const raw = JSON.parse(text) as RawRmConf;
    return {
      rtpPath: stringField(raw.rtp_path),
      projectPath: stringField(raw.project_path),
      legacyMode: boolField(raw.legacy_mode),
      legacyModeWidth: numberField(raw.legacy_mode_width, 544),
      legacyModeHeight: numberField(raw.legacy_mode_height, 416),
      cnVerRmva: boolField(raw.cn_ver_rmva)
    };
  } catch {
    return null;
  }
}
