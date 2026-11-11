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
