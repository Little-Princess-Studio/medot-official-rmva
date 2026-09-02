import { mkdir } from '@tauri-apps/plugin-fs';
import { joinPaths, normalizePath } from '@core/utils/path';
import { safeWriteFile } from '@core/services/persistence';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import { RMVA_ASSET_DIRECTORIES } from './assetTargetDefinitions';

export interface WriteRmConfOptions {
  rtpPath?: string;
}

interface RmConfDocument {
  rtp_path: string;
  legacy_mode: boolean;
  legacy_mode_width: number;
  legacy_mode_height: number;
  project_path: string;
  cn_ver_rmva: boolean;
}

export async function writeRmConf(targetPath: string, opts?: WriteRmConfOptions): Promise<string> {
  const normalizedTargetPath = normalizePath(targetPath);
  const projectPath = await resolveRmvaProjectRoot(normalizedTargetPath);
  const rmConf: RmConfDocument = {
    rtp_path: opts?.rtpPath ?? '',
    legacy_mode: false,
    legacy_mode_width: 640,
    legacy_mode_height: 480,
    project_path: projectPath,
    cn_ver_rmva: false
  };

  // Materialize the conventional asset folders even while empty so a newly
  // opened project makes each resource's intended home immediately obvious.
  await mkdir(joinPaths(projectPath, 'Data'), { recursive: true });
  await mkdir(joinPaths(projectPath, 'Graphics'), { recursive: true });
  await mkdir(joinPaths(projectPath, 'Audio'), { recursive: true });
  for (const [root, subfolder] of RMVA_ASSET_DIRECTORIES) {
    await mkdir(joinPaths(projectPath, root, subfolder), { recursive: true });
  }

  await safeWriteFile(
    joinPaths(normalizedTargetPath, 'rm_conf.json'),
    JSON.stringify(rmConf, null, 2),
    normalizedTargetPath
  );
  return projectPath;
}
