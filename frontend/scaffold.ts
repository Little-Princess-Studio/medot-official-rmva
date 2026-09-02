import { mkdir, readDir, readFile } from '@tauri-apps/plugin-fs';
import type { GameProject } from '@core/store/useProjectStore';
import { joinPaths, normalizePath } from '@core/utils/path';
import { RMVA_COPY_MANIFEST, resolveRmvaSourceRoot } from './copyManifest';
import type { RmvaCopyManifest } from './copyManifest';
import { writeRmConf } from './rmConf';
import { safeWriteFile } from '@core/services/persistence';

/**
 * Convert a manifest glob (supporting `**`, `*`, `?`) into an anchored RegExp.
 * Matching is always performed against forward-slash relative paths.
 */
function globToRegExp(glob: string): RegExp {
  let pattern = '';
  let index = 0;

  while (index < glob.length) {
    const char = glob[index];

    if (char === '*') {
      const isGlobstar = glob[index + 1] === '*';
      if (isGlobstar) {
        // `**/` collapses zero-or-more leading path segments; bare `**` spans anything.
        if (glob[index + 2] === '/') {
          pattern += '(?:.*/)?';
          index += 3;
        } else {
          pattern += '.*';
          index += 2;
        }
      } else {
        pattern += '[^/]*';
        index += 1;
      }
    } else if (char === '?') {
      pattern += '[^/]';
      index += 1;
    } else if ('\\^$.|+()[]{}'.includes(char)) {
      pattern += '\\' + char;
      index += 1;
    } else {
      pattern += char;
      index += 1;
    }
  }

  return new RegExp('^' + pattern + '$');
}

function compileGlobs(globs: string[]): RegExp[] {
  return globs.map(globToRegExp);
}

function matchesAny(relativePath: string, matchers: RegExp[]): boolean {
  return matchers.some((matcher) => matcher.test(relativePath));
}

/** Parent directory of an absolute path, separator-agnostic. */
function parentDirectory(path: string): string {
  const separatorIndex = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return separatorIndex < 0 ? '' : path.slice(0, separatorIndex);
}

/**
 * Copy a single file as raw bytes so binary assets (e.g. the marshal DLL)
 * survive intact, creating the parent directory tree on demand.
 */
async function copyFileBytes(sourceFile: string, targetFile: string, allowedRoot: string): Promise<void> {
  const bytes = await readFile(sourceFile);
  const directory = parentDirectory(targetFile);

  if (directory) {
    await mkdir(directory, { recursive: true });
  }

  await safeWriteFile(targetFile, bytes, allowedRoot);
}

/**
 * Walk the manifest source root, copying every file that matches an include glob
 * and is not excluded. Excluded subtrees (e.g. `mruby-ext/**`, `.godot/**`) are
 * pruned so we never descend into them.
 */
async function copyManifestTree(manifest: RmvaCopyManifest, targetPath: string): Promise<void> {
  const includeMatchers = compileGlobs(manifest.includeGlobs);
  const excludeMatchers = compileGlobs(manifest.excludeGlobs);
  const sourceRoot = normalizePath(manifest.sourceRoot);

  const walk = async (absoluteDir: string, relativeDir: string): Promise<void> => {
    const entries = await readDir(absoluteDir);

    for (const entry of entries) {
      if (!entry.name) {
        continue;
      }

      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      const absolutePath = joinPaths(absoluteDir, entry.name);

      if (entry.isDirectory) {
        // Prune whole subtrees the manifest excludes before paying for a readDir.
        if (matchesAny(`${relativePath}/`, excludeMatchers)) {
          continue;
        }
        await walk(absolutePath, relativePath);
        continue;
      }

      if (!entry.isFile) {
        continue;
      }

      if (!matchesAny(relativePath, includeMatchers)) {
        continue;
      }

      // Exclusion always wins over inclusion (e.g. Scenes/** vs **/*.rvdata2).
      if (matchesAny(relativePath, excludeMatchers)) {
        continue;
      }

      await copyFileBytes(absolutePath, joinPaths(targetPath, ...relativePath.split('/')), targetPath);
    }
  };

  await walk(sourceRoot, '');
}

/**
 * Scaffold an RPG Maker VX Ace project: copy the RGSS runtime per the T3 copy
 * manifest, write `rm_conf.json`, and materialize the conventional data and
 * asset folder structure via the T4 writer so an empty project still makes
 * each resource's intended home clear before returning the editor `GameProject`.
 */
export async function scaffoldRmva(targetPath: string): Promise<GameProject> {
  const normalizedTargetPath = normalizePath(targetPath);

  await copyManifestTree(
    { ...RMVA_COPY_MANIFEST, sourceRoot: await resolveRmvaSourceRoot() },
    normalizedTargetPath
  );
  const rmvaProjectRoot = await writeRmConf(normalizedTargetPath);

  const project: GameProject = {
    projectPath: normalizedTargetPath,
    templateId: 'rmva',
    assetConfig: {
      tilesetsDir: normalizePath(joinPaths(rmvaProjectRoot, 'Graphics')),
      dataDir: normalizePath(joinPaths(rmvaProjectRoot, 'Data')),
      pluginsDir: normalizePath(joinPaths(normalizedTargetPath, 'Plugins')),
      globalTileSize: 32
    },
    maps: {}
  };

  // Persist the project config so the `templateId: 'rmva'` marker survives a
  // close/reopen. `loadExistingProjectDefinition` reads `editor_project.json`
  // from the project root first, and `isRmvaProject` (the RMVA menu gate) keys
  // off this marker — without the on-disk copy the Import/Export menu actions
  // vanish on the next open. Mirrors the Standard template's write pattern.
  const configPath = normalizePath(joinPaths(normalizedTargetPath, 'editor_project.json'));
  await safeWriteFile(configPath, JSON.stringify(project, null, 2), normalizedTargetPath);

  return project;
}
