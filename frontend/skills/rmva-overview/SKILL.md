# RMVA Template Architecture & Development Playbook

Read this overview first whenever working on an open RPG Maker VX Ace (`templateId: "rmva"`) project. It covers the exact physical layout, dual runtime targets, persistence rules, role ownership, and verification loop so you do not waste turns exploring basics.

## 1. Physical Project Layout (Do Not Confuse `data/` with `RMProject/Data/`)

An RMVA project hosted in Medot has **two distinct layers** on disk:

| Path                                                                                  | Owner                       | Purpose                                                                                                                                                      |
| ------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `editor_project.json`                                                               | Medot Editor                | Saved editor manifest (`core.runtime.preflight` checks this file via `savedManifestPath`).                                                               |
| `data/maps/*.map.json`, `data/events/*.event.json`, `data/database/*.json`      | Medot Editor                | Medot's editable JSON representation. `core.settings.project.files.list({ dir: "data" })` lists **this** folder, NOT native `.rvdata2` files!      |
| `RMProject/Data/*.rvdata2`                                                          | Native RMVA & RGSS-Godot    | The actual Ruby Marshal binary data (`Scripts.rvdata2`, `System.rvdata2`, `Map001.rvdata2`, `Tilesets.rvdata2`, etc.) loaded by the game at runtime. |
| `RMProject/Graphics/{Characters,Tilesets,Parallaxes,Faces,Pictures,...}`            | Native RMVA & RGSS-Godot    | Game visual assets on disk.                                                                                                                                  |
| `GameScripts/` (`scripts.config.json` + `*.rb`)                                 | Medot Script Workspace      | Unpacked Ruby scripts managed by `core.scripts.*` (`prepare` unpacks `RMProject/Data/Scripts.rvdata2`; `package` repacks it).                        |
| `project.godot`, `RGSS/main.rb`, `Scripts/`, `Scenes/`, `Shaders/`          | Embedded RGSS-Godot Runtime | Present when `backendEngineId === "godot-rmva"`. `RGSS/main.rb` is the RGSS3 bootstrap at the project root (not `RMProject/RGSS/`).                    |
| `.medot/design-brief.md`, `.medot/design-brief-assets/`, `.medot/verification/` | Medot Agent                 | Design brief, approved style anchor images, and QA runtime screenshots.                                                                                      |

Always check `resolvedPath` returned by `core.settings.project.files.list` (and `core.settings.project.directories.read`) before assuming which physical folder you are looking at.

## 2. Save vs Export (Critical Distinction)

- **In-project save (`core.project.save`)**: Commits editor JSON drafts AND runs the RMVA save hook (`registerProjectSaveHook`) to **atomically serialize changes back into `RMProject/Data/*.rvdata2`** inside the current project. This is the standard way to make editor changes playable in-game.
- **External export (`rmva-support.project.export.preflight` → `rmva-support.project.export.export`)**: Writes a standalone native copy to an **explicit separate external directory** (`outputDir`). It intentionally rejects targeting the open project's own `RMProject/Data/`. Always call `preflight` first to obtain the exact 64-hex `revision` and pass it as `expectedRevision` to `export`.

## 3. Dual Runtime Targets (`rmva-native` vs `rmva-godot`)

An RMVA project with `backendEngineId: "godot-rmva"` registers **two** runtime targets in `core.runtime.preflight`:

| Target ID       | Runtime                                                     | Resolution Limit                                                                                                                                           | When to Use                                                                           |
| --------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `rmva-native` | Original RPG Maker VX Ace (`RMProject/Game.exe`, RGSS300) | **Hard engine cap: 640×480** (default 544×416). Calls like `Graphics.resize_screen(1024, 416)` are silently clamped/ignored by RGSS300!          | Verifying vanilla VX Ace compatibility or standard 544×416 / 640×480 games.         |
| `rmva-godot`  | Embedded RGSS-Godot (.NET / Godot 4.6)                      | **No 640×480 cap** (`RGSS/graphics.rb` supports `Graphics.resize_screen(width, height)` for widescreen such as `1024×416` or `1280×720`). | Verifying custom widescreen layouts, parallax showcases, or Godot-hosted RMVA builds. |

Never debug a "544×416 instead of 1024×416" issue on `rmva-native`—switch the target to `rmva-godot` via `core.runtime.targets.select`.

## 4. Capability Map by Domain

- **Read-only inspection (PM, Planner, QA, Code Mode)**:
  - Project & maps: `project.context`, `map.collection.read`, `map.read`, `map.tiles.read`, `rmva-support.map.authoring.read`, `rmva-support.map.regions.read`, `core.project.analysis.run`, `core.project.analysis.batch`.
  - Events & database: `rmva-support.events.read`, `rmva-support.event.pages.read`, `rmva-support.event.graph.read`, `rmva-support.event.graph.catalog`, `rmva-support.database.read`, `rmva-support.database.commands.read`, `rmva-support.database.commands.catalog`.
  - Scripts & files: `core.scripts.files.list`, `core.scripts.files.read`, `core.scripts.search`, `core.scripts.order.read`, `core.settings.project.files.list`, `core.settings.project.files.read`, `core.image.inspect`.
  - Batch reads in 1 turn: `core.workspace.code.run` supports all project-scoped read tools including `rmva-support.*`.
- **Art, Tilesets & Map Painting (`rmva-support.artist`)**:
  - Canvas workflows: `rmva-scene-interior`, `rmva-scene-outdoor`, `rmva-walking-fast`, `walking-preset`, `rmva-tilemap` via `canvas.applyGraphSpec` / `canvas.insertWorkflow` → `canvas.landOutput(commit: true)`.
  - Tileset binding & deterministic painting: `rmva-support.tileset.bindSheet` → `rmva-support.tileset.labelPrefabs` → `rmva-support.tileset.stampLayout` / `rmva-support.tileset.stampPrefab` (requires `.tileset.json` sidecar generated by `tilesetPack`).
- **Gameplay Logic, Scripts & Saving (`rmva-support.programmer`)**:
  - Map structure/properties/playerStart/events: `rmva-support.map.authoring.apply`, `rmva-support.map.regions.{apply,fill,rectangle}`.
  - Event graphs, conditions, graphics & database: `rmva-support.event.graph.apply`, `rmva-support.eventCondition.edit`, `rmva-support.eventGraphic.edit`, `rmva-support.database.edit`, `rmva-support.database.commands.edit`.
  - Ruby scripts (`Scripts.rvdata2`): `core.scripts.prepare` → `core.scripts.files.edit` / `core.scripts.order.{insert,move,rename,delete}` → `core.scripts.package`.
  - Engine/target files (last resort, user-approved): `core.settings.project.targetFiles.edit`.
  - Commit to disk & native `.rvdata2`: `core.project.save`.
- **Dialogue Copy (`rmva-support.writer`)**:
  - `rmva-support.dialogue.edit` (preserves native Show Text formatting and line count).
- **Independent Verification & Live Playtest (`rmva-support.qa`)**:
  - Static & simulation: `rmva-support.map.authoring.read` (check `playability`), `rmva-support.events.validate`, `rmva-support.events.simulate`, `verify.runUnit`.
  - Live runtime playtest: `core.runtime.preflight` → (optional `core.runtime.targets.select`) → `core.runtime.launch({ targetId, targetRevision, skipSave: true })` → `verify.computerUse.acquire({ pid, jobId, reason })` → `verify.computerUse.step` (`wait`, `keyPress` with `holdMs`/`repeat`, `click`, `typeText`, `screenshot`) → `verify.computerUse.release` → `core.runtime.stop` → inspect screenshot with `core.image.inspect` → `review.result`.

## 5. Common Pitfalls to Avoid

1. **Never treat `core.runtime.launch` without `skipSave: true` as QA-safe**: QA is read-only; pass `skipSave: true` when launching an already-saved project.
2. **Never leave the player on tile ID `0`**: In RMVA, tile `0` carries passability flag `16` (skip); an unpainted/all-zero cell blocks movement completely.
3. **Never write dirty autostart flags to bypass title screens**: Use `verify.computerUse.step` with `{ kind: "keyPress", keys: ["Enter"] }` to start the game and `{ kind: "keyPress", keys: ["Right"], holdMs: 600 }` to walk.
4. **Never guess tool IDs or revisions**: Use `capability.search({ query, includeSchema: true })` (supports multi-word keywords and wildcards like `rmva-support.tileset.*`) and always read fresh revisions before edits.
