# RMVA Godot runtime

`rgss-godot/` is **generated**, not source. `npm run runtime:prepare` produces it
from the `vendor/rgss-godot` submodule at the commit the template repo pins, plus
the managed assemblies compiled from that same revision. The directory is
gitignored: never commit it, and never hand-edit it.

`template:prepare` runs the same script; the packaging pipeline calls that before
it collects the `runtime/rgss-godot` resource. `runtime:managed` is kept as an
alias for existing callers.

```bash
npm run runtime:prepare
# or: node runtime/build-managed-runtime.mjs [--source dir --pin sha] [--output dir]
```

## Requirements

- The `vendor/rgss-godot` submodule is initialized at the pinned commit. The
  script reads the pin from the template repo's index (the gitlink) and refuses
  to run when the checkout is absent, at another commit, or has modified tracked
  files. It never fetches, checks out or updates the submodule.
- The .NET SDK is on PATH, with NuGet access on a cold cache.
- No running editor or Godot process: Windows refuses to rename the output
  directory while it is held open. The script reports that and leaves the
  previous snapshot untouched.

## What is produced

Only allowlisted **tracked** files are copied, so tests, docs, dev config,
caches and game data cannot leak into a package:

| Path | Contents |
|---|---|
| `Scenes/`, `Scripts/`, `RGSS/`, `Shaders/`, `Plugins/` | runtime sources and native libraries |
| `project.godot`, `RGSS-Godot.csproj` | Godot project and build definition |
| `icon.svg` | optional, when present upstream |
| `managed/` | the 7 compiled assemblies (below) |
| `provenance.json` | source path, pinned commit, assembly list |

Markdown files inside allowlisted directories are excluded, the
`[editor_plugins]` section is stripped from `project.godot`, and the
machine-local `GodotSharpDir` override is stripped from the csproj, so a
developer's Godot install path never ships. Native libraries are validated as
real binaries (PE/ELF/Mach-O): an empty file or a Git LFS pointer fails the
build instead of shipping a placeholder.

The build runs in a temporary copy, so `.godot/`, `bin/` and `obj/` never reach
the snapshot. The output directory is replaced by an all-or-nothing rename only
after the source was validated, the build succeeded, and every declared
assembly was staged.

## Compiled managed runtime (`managed/`)

A direct Godot launch does not compile C#. Its .NET host loads the game
assembly from `<project>/.godot/mono/temp/bin/Debug/`, so a package that ships
only `Scripts/*.cs` launches to a black screen: `Scenes/Boot.tscn` references
`res://Scripts/GameManager.cs`, but there is no assembly to instantiate.

`runtime/managed-assemblies.json` is the single declared list:

| File | Why it is needed |
|---|---|
| `RGSS-Godot.dll` | the game assembly itself |
| `RGSS-Godot.deps.json` | resolves the managed dependency graph |
| `RGSS-Godot.runtimeconfig.json` | selects the .NET 8 runtime |
| `GodotSharp.dll`, `GodotSharpEditor.dll` | Godot's managed API (Debug builds reference the editor assembly too) |
| `MRuby.Library.dll` | the mruby binding |
| `ICSharpCode.SharpZipLib.dll` | rvdata2 compression |

PDBs, XML docs, `.godot/`, `bin/` and `obj/` are build by-products and are not
shipped. `managed/**` is excluded from the project copy: those assemblies belong
in Godot's run directory, not beside `project.godot`.

`frontend/copyManifest.ts` stages and preflights the same names into
`.godot/mono/temp/bin/Debug/`. A spec fails if the two lists drift, and
scaffolding fails before writing any project file when an assembly is missing.

## Native libraries

`Plugins/<os>/` comes from the pinned submodule. On Windows all five
`libmruby*_x64.dll` files are tracked there, so no external directory is needed;
the script copies exactly those tracked files and rejects anything that is not a
real binary. Do not point it at a local build tree: a user-supplied DLL is not
the pinned revision and would silently replace the shipped one.

The Ruby bootstrap runs scripts from a Ruby-owned Fiber. The managed bridge
compiles script procs and returns them before Ruby calls them, so a frame yield
never crosses a managed callback stack. Stock VX Ace compatibility patches run
only when the imported scripts define the corresponding managers. The native
Medot starter registers an rgss_main callback and uses one viewport for its
background, player and caption.
