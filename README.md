# medot-rmva-support

RPG Maker VX Ace (RMVA) template for the [Medot editor](https://github.com/Little-Princess-Studio/Medot-Editor).

Consumed by the editor as a git submodule at `vendor/medot-rmva-support`.

## Model capabilities

The RMVA template owns walking-sprite presets and graph entry points. It does
not register H3 or image models. Walking features require the editor's `image`
and `walking-video` capabilities, supplied by separately installed model
plugins. Without them the features are disabled; ordinary project editing and
rvdata2 import/export remain available. Model settings and credentials stay in
the editor core, and generation runs in a separate generation backend process.

## Project creation and the Godot engine

New-project creation has two independent stages:

- The data stage (`scaffoldRmva`) offers a new game or a complete existing game
  import. A new game uses the backend's real RGSS3 class defaults to create all
  13 database tables, MapInfos, and the first map. Import copies the selected
  game into `RMProject`, preserving assets and licensed runtime files. The target
  must be outside the source directory. Both choices write `rm_conf.json`, native
  data under `RMProject/Data`, and editable documents under `data/maps`,
  `data/database`, and `data/events`. The data stage never resolves
  the RGSS-Godot source root. New games do not include licensed runtime files;
  imports preserve the source game's files. A **None** project needs only the
  current RMVA template backend.
- The optional `godot-rmva` engine stage (`scaffoldRmvaGodot`) copies the real
  RGSS-Godot runtime bundled in `runtime/rgss-godot` by this template package.

Core persists `editor_project.json` after both stages succeed. Users do not
select a runtime checkout or edit sourceRoot configuration. Only the Godot .NET
engine executable is configured through runtime settings to launch the game.

Every project owns `.medot/rmva/state.json`: raw native graphs, numeric map/event
identities, and SHA-256 baselines. Save patches those graphs from the current
editor snapshot, serializes bytes through `serialize_rvdata2_bytes`, and submits
native files, editor documents, and updated baselines in one core transaction.
External changes to active native data stop the save. Deleted maps leave native
files orphaned but remove their MapInfos entries. Map `formatData.rmvaMapId`
preserves native identity when an editor map is renamed or moved. Projects
without a baseline must be imported into a new Medot project before native saves.

Run targets use `RMProject` as the native working directory. Fresh game creation
does not manufacture `Game.exe` or licensed assets: import a complete game or
configure a real executable in runtime settings. The optional Godot target uses
the copied runtime at the Medot project root and requires a configured Godot
**.NET** executable. Export reads persisted project state, so reopening the editor
does not require another import in the same session. Event conversion errors stop
both save and export.

With RMVA package `0.1.2` and a host that supports read-only script preflight,
launching native VX Ace before initializing external script editing leaves the
original `Scripts.rvdata2` untouched, including archives with non-UTF-8 source.
Opening the script folder or execution order explicitly initializes the script
workspace. Once `scripts.config.json` exists, launch checks for unregistered
files and repacks the configured scripts in order. The Godot target still
prepares its external script workspace before launch.

## Why one repo with two directories

A template is two halves that must ship together:

| Directory | What it is | How the editor consumes it |
|---|---|---|
| `frontend/` | The editor plugin: schemas, editor surfaces, commands, widgets, the rvdata2 ⇄ editor conversion pipeline | Discovered through `medot-template.json`; compiled with the host for development or into an installable package |
| `backend/` | A standalone Rust binary owning the mruby FFI that reads/writes `.rvdata2` | Built separately; spawned by the editor as a separate process |

They are versioned as ONE repo because their contract (the RPC method names and
payload shapes) changes on both sides at once. Two repos would let a consumer
pin mismatched halves.

## The editor never links mruby

`backend/` runs as a **separate process** and talks to the editor over a
loopback WebSocket the editor listens on. That is what lets a third-party
template ship its own FFI without the editor being rebuilt, and means a
template crash cannot take the editor down.

Protocol and design rationale live in the editor repo:
`docs/plans/template-process-rpc.md`.

### Atomicity stays in the editor

The backend only serialises bytes into a staging path **the editor chose**.
Backup, commit and rollback never cross the process boundary, so a template
killed mid-export cannot corrupt a project file. The template has no disk write
access at all — it calls back into `editor.safeWrite`, which enforces an
`allowedRoot` sandbox.

## Building

The native mruby library is not committed. Build it from the editor repo:

```bash
scripts/build-mruby.sh      # needs rake + xmake
```

That installs `libmruby_x64.{dylib,so}` into `backend/libs/`.

Then, from the editor repository root:

```bash
cargo build --manifest-path vendor/medot-rmva-support/backend/Cargo.toml
npx vitest run vendor/medot-rmva-support/frontend
```

To create an installable package, stage the backend executable and required
native libraries together in a directory, then run:

```bash
npm run template:pack -- vendor/medot-rmva-support --backend-dir /absolute/path/to/native-files
```

The descriptor keeps plugin ID `rmva-support` and template ID `rmva` independent
of the repository name. Frontend exports use generic `template_export_batch`;
the editor still owns all staging, backup, commit and rollback operations.

## Maintenance

Commit and push template changes in this repository first, then pin that commit
in the editor's submodule reference. Do not commit generated native libraries,
build output or local copyrighted game data.

## Licensing note

`backend/rmva-ruby/` contains RGSS3 class definitions reimplemented for mruby;
see `backend/rmva-ruby/PROVENANCE.md`. No Enterbrain assets or RTP data are
included in this repository.
