import { exists, mkdir, readFile } from '@tauri-apps/plugin-fs';
import type { GameProject } from '@core/store/useProjectStore';
import { getSeparator, joinPaths, normalizePath } from '@core/utils/path';
import { safeWriteFile } from '@core/services/persistence';

/**
 * A stock VX Ace `Game.exe` resolves `Game.ini`, `Data/` and its RGSS library
 * from the directory that contains the executable, not from the process
 * working directory. Pointing an external executable at RMProject would
 * therefore run the source game. The editor instead stages the selected
 * executable and the DLL that the project's own `Game.ini` declares, then
 * launches the project-local copy.
 */
export interface RmvaNativeRuntime {
  /** Executable the editor launches. */
  readonly executable: string;
  /** External executable to copy from, or null when the project owns it. */
  readonly sourceExecutable: string | null;
  readonly dllSource: string | null;
  readonly dllTarget: string | null;
  readonly unavailableReason?: string;
}

const parentDirectory = (path: string): string => {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index < 0 ? '' : path.slice(0, index);
};

const canonicalPath = (path: string): string => {
  const normalized = normalizePath(path).replace(/[\\/]+$/, '');
  return getSeparator() === '\\' ? normalized.toLowerCase() : normalized;
};

const sameDirectory = (left: string, right: string): boolean =>
  canonicalPath(left) === canonicalPath(right);

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

async function firstExisting(candidates: readonly string[]): Promise<string | null> {
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  return null;
}

/**
 * Read the `Library=` value from the project's current `Game.ini`.
 *
 * Only the declaration in the working project matters: it names the RGSS DLL
 * the project-local executable will load. A missing or empty value returns
 * `null`; callers must not guess a library name.
 */
export async function readRmvaGameIniLibrary(nativeRoot: string): Promise<string | null> {
  const path = joinPaths(nativeRoot, 'Game.ini');
  if (!await exists(path)) return null;
  const text = new TextDecoder().decode(await readFile(path));
  for (const line of text.split(/\r?\n/)) {
    const match = /^[ \t]*Library[ \t]*=(.*)$/i.exec(line);
    if (match === null) continue;
    const value = match[1].trim();
    return value.length > 0 ? value : null;
  }
  return null;
}

/**
 * Split a project-relative library declaration into path segments.
 *
 * Absolute paths and `..` traversal are rejected: a project-local runtime
 * cannot satisfy them, and staging must never write outside the project.
 */
function relativeLibrarySegments(library: string): string[] | null {
  const normalized = library.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return null;
  const segments = normalized.split('/').filter((part) => part.length > 0 && part !== '.');
  if (segments.length === 0 || segments.includes('..')) return null;
  return segments;
}

/**
 * Resolve which executable to launch and what must be staged first.
 *
 * - No configured executable: launch the project's own `RMProject/Game.exe`.
 * - Configured executable whose directory is RMProject: use it as is.
 * - Any other configured executable: launch `RMProject/Game.exe`, staging it
 *   and the DLL declared by the project's `Game.ini` at the declared relative
 *   path (e.g. `System/RGSS300.dll`).
 */
export async function resolveRmvaNativeRuntime(
  project: GameProject,
  nativeRoot: string
): Promise<RmvaNativeRuntime> {
  const localExecutable = joinPaths(nativeRoot, 'Game.exe');
  const configured = project.settings?.runtimeExecutables?.['rmva-native']?.trim() ?? '';

  if (configured.length === 0) {
    return await exists(localExecutable)
      ? { executable: localExecutable, sourceExecutable: null, dllSource: null, dllTarget: null }
      : {
          executable: '',
          sourceExecutable: null,
          dllSource: null,
          dllTarget: null,
          unavailableReason:
            'Game.exe is missing from RMProject. Import a complete VX Ace game with its licensed runtime, or choose its executable in runtime settings.'
        };
  }

  const source = normalizePath(configured);
  if (!await exists(source)) {
    return {
      executable: '',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null,
      unavailableReason: `Configured VX Ace executable does not exist: ${configured}`
    };
  }

  // Only an executable directly in RMProject already reads this project's
  // Game.ini and Data. A nested project copy still has the wrong module
  // directory, so it is staged like an external one.
  if (sameDirectory(parentDirectory(source), nativeRoot)) {
    return { executable: source, sourceExecutable: null, dllSource: null, dllTarget: null };
  }

  const library = await readRmvaGameIniLibrary(nativeRoot);
  if (library === null) {
    return {
      executable: '',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null,
      unavailableReason:
        'The project Game.ini does not declare a Library= RGSS DLL, so the selected VX Ace executable cannot be staged. Restore Game.ini from the original game.'
    };
  }

  const segments = relativeLibrarySegments(library);
  if (segments === null) {
    return {
      executable: '',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null,
      unavailableReason:
        `Game.ini declares an RGSS library outside the project: ${library}. ` +
        'A project-local runtime requires a relative path such as System\\RGSS300.dll.'
    };
  }

  const dllTarget = joinPaths(nativeRoot, ...segments);
  const sourceDirectory = parentDirectory(source);
  const candidates = [...new Set([
    joinPaths(sourceDirectory, ...segments),
    // Legitimate original Game.exe distributions keep the DLL next to the
    // executable instead of under System/.
    joinPaths(sourceDirectory, segments[segments.length - 1])
  ])];
  const dllSource = await firstExisting(candidates);
  if (dllSource === null) {
    return {
      executable: '',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null,
      unavailableReason:
        `The selected VX Ace runtime does not include the RGSS library declared by Game.ini: ${library}. ` +
        `Expected ${candidates.join(' or ')}.`
    };
  }

  return { executable: localExecutable, sourceExecutable: source, dllSource, dllTarget };
}

async function copyRuntimeFile(source: string, target: string, allowedRoot: string): Promise<void> {
  const bytes = await readFile(source);
  if (await exists(target) && sameBytes(await readFile(target), bytes)) return;
  const directory = parentDirectory(target);
  if (directory.length > 0) await mkdir(directory, { recursive: true });
  await safeWriteFile(target, bytes, allowedRoot);
}

/**
 * Copy the selected runtime into the project. Only the executable and its
 * declared DLL are written; Data, Game.ini, Scripts and assets are untouched.
 * Returns the executable the editor should launch.
 */
export async function stageRmvaNativeRuntime(
  project: GameProject,
  nativeRoot: string
): Promise<string> {
  const runtime = await resolveRmvaNativeRuntime(project, nativeRoot);
  if (runtime.unavailableReason) throw new Error(runtime.unavailableReason);
  if (runtime.sourceExecutable === null) return runtime.executable;

  await copyRuntimeFile(runtime.sourceExecutable, runtime.executable, project.projectPath);
  if (runtime.dllSource !== null && runtime.dllTarget !== null) {
    await copyRuntimeFile(runtime.dllSource, runtime.dllTarget, project.projectPath);
  }
  return runtime.executable;
}
