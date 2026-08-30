import { getSourceRoot } from './templateBridge';

export interface RmvaCopyManifest {
  sourceRoot: string;
  includeGlobs: string[];
  excludeGlobs: string[];
}

/**
 * Glob rules for the RGSS-Godot runtime copy. `sourceRoot` is deliberately
 * absent: it is machine-specific and resolved at call time via
 * {@link resolveRmvaSourceRoot}.
 */
export const RMVA_COPY_MANIFEST: Omit<RmvaCopyManifest, 'sourceRoot'> = {
  includeGlobs: [
    'Scenes/**',
    'Scripts/**',
    'RGSS/**',
    'Shaders/**',
    'Plugins/windows/*.dll',
    'project.godot',
    '*.csproj',
    'icon.svg',
    'addons/**'
  ],
  excludeGlobs: [
    'mruby-ext/**',
    '.godot/**',
    'bin/**',
    'obj/**',
    'docs/**',
    'tests/**',
    '.git/**',
    '**/*.rvdata2',
    'RMProject/**',
    '**/*.rvdata'
  ]
};

/**
 * Resolve the RGSS-Godot runtime root from the template's own config
 * (`medot.rmva.config.json`, `sourceRoot`). Throws an actionable error when
 * unset, which is the default: hardcoding one developer's absolute path made
 * RMVA project creation fail on every other machine.
 */
export async function resolveRmvaSourceRoot(): Promise<string> {
  // Not wrapped in try/catch: an IPC failure should surface as-is, and the
  // ES2020 target predates `Error.cause`, so re-throwing a new Error here
  // would discard the original stack.
  const configured: unknown = await getSourceRoot();

  if (typeof configured !== 'string' || configured.trim() === '') {
    throw new Error(
      'RMVA project creation needs the RGSS-Godot runtime path. Set "sourceRoot" ' +
        'to its absolute path in medot.rmva.config.json (next to the executable).'
    );
  }

  return configured;
}
