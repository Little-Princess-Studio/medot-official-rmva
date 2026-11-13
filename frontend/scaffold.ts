import { exists, mkdir, readDir, readFile } from '@tauri-apps/plugin-fs';
import type { GameProject } from '@core/store/useProjectStore';
import type { ProjectTemplateScaffoldOptions } from '@core/plugins/types';
import { joinPaths, normalizePath } from '@core/utils/path';
import {
  assertRmvaManagedAssemblies,
  RMVA_COPY_MANIFEST,
  RMVA_GODOT_RUN_ASSEMBLY_DIR,
  resolveRmvaSourceRoot,
  rmvaManagedAssemblyManifest
} from './copyManifest';
import type { RmvaCopyManifest } from './copyManifest';
import { writeRmConf } from './rmConf';
import { safeWriteFile } from '@core/services/persistence';
import { readRmvaDefaultProject, readRmvaNativeRuntime } from './templateBridge';
import { initializeRmvaProject } from './projectWorkflow';
import { isSelfContainedRmvaProject, setupRmvaRtp, validateRmvaRtpPath } from './rtpResolver';

class RmvaScaffoldRtpError extends Error {
  readonly name = 'RmvaScaffoldRtpError';
  constructor(message: string) {
    super(message);
  }
}

const INVALID_EXPLICIT_RTP_MESSAGE =
  'The selected folder is not an RPG Maker VX Ace RTP: it must contain Graphics/Tilesets with image files. ' +
  '所选文件夹不是有效的 RPG Maker VX Ace RTP：必须包含带图像文件的 Graphics/Tilesets 文件夹。';

const EXTERNAL_RTP_REQUIRED_MESSAGE =
  'An external RPG Maker VX Ace RTP folder is required unless importing a self-contained game with Graphics/Tilesets. ' +
  '除非导入自带 Graphics/Tilesets 的独立完整游戏，否则必须指定有效的 RPG Maker VX Ace RTP 路径。';

async function resolveScaffoldRtpPath(
  source: ProjectTemplateScaffoldOptions['source']
): Promise<string | null> {
  const sourceProjectPath = source?.id === 'import' ? source.path : undefined;
  if (sourceProjectPath !== undefined && await isSelfContainedRmvaProject(sourceProjectPath)) return null;
  const rawOptions = source?.options;
  if (rawOptions !== undefined && Object.prototype.hasOwnProperty.call(rawOptions, 'rtpPath')) {
    const explicit = rawOptions.rtpPath;
    if (explicit === null) {
      if (source?.id === 'new') return null;
      if (source?.id === 'import' && sourceProjectPath !== undefined && await isSelfContainedRmvaProject(sourceProjectPath)) {
        return null;
      }
      throw new RmvaScaffoldRtpError(EXTERNAL_RTP_REQUIRED_MESSAGE);
    }
    if (typeof explicit !== 'string') {
      throw new RmvaScaffoldRtpError(INVALID_EXPLICIT_RTP_MESSAGE);
    }
    const validation = await validateRmvaRtpPath(explicit);
    if (!validation.valid) {
      throw new RmvaScaffoldRtpError(
        validation.reason === 'empty' ? EXTERNAL_RTP_REQUIRED_MESSAGE : INVALID_EXPLICIT_RTP_MESSAGE
      );
    }
    return validation.rtpPath;
  }
  return setupRmvaRtp(sourceProjectPath);
}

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
      if (entry.isSymlink) throw new Error(`RMVA source contains a symbolic link: ${absolutePath}. Import a self-contained game folder.`);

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
 * Scaffold the editor-owned half of an RPG Maker VX Ace project: write
 * `rm_conf.json` and materialize the conventional data and asset folder
 * structure via the T4 writer so an empty project still makes each resource's
 * intended home clear before returning the editor `GameProject`.
 *
 * This is the base stage and runs for every RMVA project. It deliberately does
 * not resolve the RGSS-Godot source root, copy runtime files, or write
 * `editor_project.json`: core persists the editor config after the optional
 * engine stage succeeds, and a data-only project must be creatable on a machine
 * with no RGSS-Godot checkout.
 */
export async function scaffoldRmva(
  targetPath: string,
  options?: ProjectTemplateScaffoldOptions
): Promise<GameProject> {
  const normalizedTargetPath = normalizePath(targetPath);
  const source = options?.source;
  if (source && source.id !== 'new' && source.id !== 'import') throw new Error(`Unknown RMVA creation source: ${source.id}`);
  if (source?.id === 'import') {
    if (!source.path?.trim()) throw new Error('Choose the existing VX Ace game folder containing Data before importing.');
    assertSeparateRmvaTarget(source.path, normalizedTargetPath);
  }
  if (await exists(normalizedTargetPath) && (await readDir(normalizedTargetPath)).length > 0) {
    throw new Error('The Medot target folder must be empty. Choose a new empty folder before creating or importing an RMVA game.');
  }
  const rtpPath = await resolveScaffoldRtpPath(source);
  const installationPath = source?.options?.installationPath;
  if (installationPath !== undefined && typeof installationPath !== 'string') {
    throw new Error('The VX Ace installation path must be a directory path.');
  }
  // Resolve the complete game before writing: a missing installation must not
  // leave a project that can only run a preview marker.
  const defaultProject = source?.id === 'import' ? null : await readRmvaDefaultProject(installationPath);
  const nativeExecutablePath = source?.options?.nativeExecutablePath;
  if (nativeExecutablePath !== undefined && typeof nativeExecutablePath !== 'string') {
    throw new Error('The native executable path must be a file path.');
  }
  const nativeRuntime = defaultProject !== null && source?.options?.nativeRuntime === true
    ? await readRmvaNativeRuntime(defaultProject.installationPath, nativeExecutablePath)
    : null;
  const rmvaProjectRoot = rtpPath ? await writeRmConf(normalizedTargetPath, { rtpPath }) : await writeRmConf(normalizedTargetPath);
  const project: GameProject = {
    projectPath: normalizedTargetPath,
    templateId: 'rmva',
    ...(rtpPath ? { rtpPath } : {}),
    assetConfig: {
      tilesetsDir: normalizePath(joinPaths(rmvaProjectRoot, 'Graphics')),
      dataDir: normalizePath(joinPaths(normalizedTargetPath, 'data', 'maps')),
      pluginsDir: normalizePath(joinPaths(normalizedTargetPath, 'Plugins')),
      globalTileSize: 32
    },
    maps: {}
  };
  if (source?.id === 'import' && source.path) {
    await copyManifestTree({ sourceRoot: source.path, includeGlobs: ['**'], excludeGlobs: [
      '.medot/**', '.godot/**', '.git/**', 'node_modules/**', 'bin/**', 'obj/**',
      'editor_project.json', 'rm_conf.json', '**/*.map.json', '**/*.event.json',
      'data/database/**', 'data/events/**'
    ] }, rmvaProjectRoot);
    await initializeRmvaProject(project);
  } else {
    if (defaultProject === null) throw new Error('The new VX Ace game source is missing.');
    for (const [fileName, bytes] of Object.entries(defaultProject.files)) {
      await safeWriteFile(joinPaths(rmvaProjectRoot, 'Data', fileName), new Uint8Array(bytes), normalizedTargetPath);
    }
    await initializeRmvaProject(project);
    await safeWriteFile(joinPaths(rmvaProjectRoot, 'Game.ini'), `[Game]\nRTP=${rtpPath ? 'RPGVXAce' : ''}\nLibrary=System\\RGSS300.dll\nScripts=Data\\Scripts.rvdata2\nTitle=Medot Game\n`, normalizedTargetPath);
    await safeWriteFile(joinPaths(rmvaProjectRoot, 'Game.rvproj2'), 'RPGVXAce 1.00\n', normalizedTargetPath);
    if (nativeRuntime !== null) {
      for (const [fileName, bytes] of Object.entries(nativeRuntime.files)) {
        const targetFile = joinPaths(rmvaProjectRoot, fileName);
        await mkdir(parentDirectory(targetFile), { recursive: true });
        await safeWriteFile(targetFile, new Uint8Array(bytes), normalizedTargetPath);
      }
    }
  }
  if (await exists(joinPaths(rmvaProjectRoot, 'Game.exe'))) {
    project.settings = {
      ...project.settings,
      lastRunTargetId: 'rmva-native',
      runtimeExecutables: { ...project.settings?.runtimeExecutables, 'rmva-native': joinPaths(rmvaProjectRoot, 'Game.exe') }
    };
  }
  return project;
}

/** Refuse self-copy before writing any target file, including lexical aliases. */
export function assertSeparateRmvaTarget(source: string, target: string): void {
  const canonical = (path: string): string => {
    const parts: string[] = [];
    for (const part of path.replace(/\\/g, '/').split('/')) {
      if (part === '.' || !part) continue;
      if (part === '..') parts.pop();
      else parts.push(part);
    }
    return parts.join('/').toLowerCase();
  };
  const from = canonical(source);
  const to = canonical(target);
  if (from === to || to.startsWith(`${from}/`)) throw new Error('The Medot target must be outside the source game folder. Choose a separate folder so importing cannot modify or recursively copy the source.');
}

/**
 * Stage the package's compiled managed runtime into a project's Godot run
 * assembly directory.
 *
 * Exported separately from {@link scaffoldRmvaGodot} so an existing project can
 * receive a corrected package runtime without being recreated. The preflight
 * runs first: a package missing an assembly must fail before this writes
 * anything, otherwise a previously working project would be left broken.
 */
export async function stageRmvaManagedAssemblies(
  targetPath: string,
  sourceRoot: string
): Promise<void> {
  await assertRmvaManagedAssemblies(sourceRoot);

  await copyManifestTree(
    rmvaManagedAssemblyManifest(sourceRoot),
    joinPaths(normalizePath(targetPath), ...RMVA_GODOT_RUN_ASSEMBLY_DIR.split('/'))
  );
}

/**
 * Materialize the RGSS-Godot runtime for an RMVA project.
 *
 * The runtime tree is generated from the template's pinned source submodule
 * and resolved through the template process. The copy is byte-preserving and
 * prunes template caches, mruby sources, and existing game data; `RMProject`
 * is created by the base scaffold and must stay editor-owned.
 *
 * The template also ships a prebuilt managed snapshot under `managed/`.
 * Godot's .NET host loads the game assembly from `.godot/mono/temp/bin/Debug/`
 * on a direct launch, so those assemblies are staged there after the runtime
 * tree. A package without them would copy the C# sources but still launch to a
 * black screen, so the preflight runs before any engine-stage write.
 */
export async function scaffoldRmvaGodot(
  targetPath: string,
  project: GameProject,
  options?: ProjectTemplateScaffoldOptions
): Promise<void> {
  const normalizedTargetPath = normalizePath(targetPath);
  const sourceRoot = await resolveRmvaSourceRoot();

  // Preflight before the runtime tree so a partial package writes nothing.
  await assertRmvaManagedAssemblies(sourceRoot);

  await copyManifestTree(
    { ...RMVA_COPY_MANIFEST, sourceRoot },
    normalizedTargetPath
  );

  await stageRmvaManagedAssemblies(normalizedTargetPath, sourceRoot);
  const executable = options?.engineOptions?.executable;
  if (typeof executable === 'string' && executable) {
    project.settings = { ...project.settings, lastRunTargetId: 'rmva-godot',
      runtimeExecutables: { ...project.settings?.runtimeExecutables, 'rmva-godot': executable } };
  }
}
