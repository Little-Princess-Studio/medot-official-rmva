# RMVA Template Architecture & Development Playbook

Read this overview first whenever working on an open RPG Maker VX Ace (`templateId: "rmva"`) project. It covers the exact physical layout, dual runtime targets, resolution limits, persistence rules, role-scoped capability map, and live verification loop.

## 1. Engine Ceiling: RGSS3 Is the Engine, Stock VX Ace Scripts Are Optional Scaffolding

Do **not** equate the capability ceiling of `templateId: "rmva"` with RPG Maker VX Ace's default tile-based RPG template.

- **True Runtime Ceiling (RGSS3 Primitives)**: The actual engine is **RGSS3** (`Sprite`, `Viewport`, `Bitmap`, `Plane`, `Tilemap`, `Window`, `Table`, `Tone`, `Color`, `Rect`, `Graphics`, `Input`, `Audio`, `Win32API`, plus Ruby 1.9.2 on `rmva-native` or mruby + Godot 4.6 on `rmva-godot`). With these primitives you can build free-pixel movement, custom cameras, layered parallax/hand-painted scenes, custom lighting/shadow compositing, bespoke non-window UI, action/real-time combat, cutscene-driven demos, or side-scrollers—none of which require stock tile grids or stock event commands.
- **Stock Scripts Are Editable & Removable**: The default `Scripts.rvdata2` sections (`Scene_Title`, `Scene_Map`, `Scene_Menu`, `Scene_Battle`, `Game_Map`, `Game_Player`, `Spriteset_Map`, `Window_*`, etc.) are **optional starter scaffolding**, not immutable engine law. Any stock script may be rewritten, bypassed, or deleted via `core.scripts.order.{delete,insert}` and `core.scripts.files.edit` whenever the game prototype calls for a cleaner custom architecture.
- **Choosing Between Stock RMVA and Custom RGSS3**:
  - Use stock maps, 32×32 tilesets, database tables, and event graphs when they accelerate classic grid-RPG exploration, triggers, or dialogue.
  - Switch directly to custom RGSS3 scenes/systems (full-canvas `Sprite`/`Viewport`/`Plane` rendering, pixel-space physics/collision, custom input/state machines, or a custom `rgss_main` loop) whenever fighting stock `Game_Player` / `Scene_Map` / `Window_Message` creates fragile workarounds.
- **Only Real Hard Limits**: Ruby 1.9.2 syntax on `rmva-native` (no `Module#prepend`), `Graphics.resize_screen` clamped to `<= 640×480` (widescreen requires `rmva-godot` + `project.godot`), and no built-in 3D/GPU shader API inside vanilla RGSS300.

## 2. Physical Project Layout (Do Not Confuse `data/` with `RMProject/Data/`)

An RMVA project hosted in Medot has **two distinct layers** on disk:

| Path | Owner | Purpose |
| --- | --- | --- |
| `editor_project.json` | Medot Editor | Saved editor manifest (`core.runtime.preflight` checks this file via `savedManifestPath`). |
| `data/maps/*.map.json`, `data/events/*.event.json`, `data/database/*.json` | Medot Editor | Medot's editable JSON representation. `core.settings.project.files.list({ dir: "data" })` lists **this** folder, NOT native `.rvdata2` files. |
| `RMProject/Data/*.rvdata2` | Native RMVA & RGSS-Godot | The actual Ruby Marshal binary data (`Scripts.rvdata2`, `System.rvdata2`, `Map001.rvdata2`, `Tilesets.rvdata2`, etc.) loaded by the game at runtime. |
| `RMProject/Graphics/{Characters,Tilesets,Parallaxes,Faces,Pictures,...}` | Native RMVA & RGSS-Godot | Game visual assets on disk. |
| `RGSS/GameScripts/` (when `backendEngineId === "godot-rmva"`) or `GameScripts/` (pure RMVA) | Medot Script Workspace | Unpacked Ruby scripts (`*.rb` + `scripts.config.json`) managed by `core.scripts.*` (`prepare` unpacks `RMProject/Data/Scripts.rvdata2`; `package` repacks it). |
| `project.godot`, `RGSS/main.rb`, `Scripts/`, `Scenes/`, `Shaders/` | Embedded RGSS-Godot Runtime | Present when `backendEngineId === "godot-rmva"`. `RGSS/main.rb` is at the project root (not `RMProject/RGSS/`). |
| `.medot/design-brief.md`, `.medot/design-brief-assets/`, `.medot/verification/` | Medot Agent | Design brief, approved style anchor images, and QA runtime screenshots. |

Always inspect `resolvedPath` returned by `core.settings.project.files.list` (and `core.settings.project.directories.read`) before assuming which physical folder you are viewing.

## 2. Save vs Export (Critical Distinction)

- **In-project save (`core.project.save`)**: Commits editor JSON drafts AND runs the RMVA save hook (`registerProjectSaveHook`) to **atomically serialize changes back into `RMProject/Data/*.rvdata2`** inside the current project. This is the standard way to make editor changes playable in-game.
- **External export (`rmva-support.project.export.preflight` → `rmva-support.project.export.export`)**: Writes a standalone native copy to an **explicit separate external directory** (`outputDir`). It intentionally rejects targeting the open project's own `RMProject/Data/`. Always call `preflight` first to obtain the exact 64-hex `revision` and pass it as `expectedRevision` to `export`.

## 3. Dual Runtime Targets & Resolution Rules (`rmva-native` vs `rmva-godot`)

An RMVA project with `backendEngineId: "godot-rmva"` registers **two** runtime targets in `core.runtime.preflight`:

| Target ID | Runtime | Default Window Title | `Graphics.resize_screen` Behavior | Custom Widescreen (`> 640×480`) |
| --- | --- | --- | --- | --- |
| `rmva-native` | Original RPG Maker VX Ace (`RMProject/Game.exe`, RGSS300) | `Medot Game` (or `Title=` in `RMProject/Game.ini`) | **Silently ignores/clamps anything above `640×480`** (default `544×416`) | Not supported by vanilla RGSS300; requires `rmva-godot` + `project.godot`. |
| `rmva-godot` | Embedded RGSS-Godot (.NET / Godot 4.6) | `RGSS-Godot (DEBUG)` (debug build, note the space before `(DEBUG)`) or `RGSS-Godot` (release build; from `project.godot` `config/name`) | **Also clamped to `<= 640×480`** in `Scripts/Graphics.cs` (`Math.Clamp(width, 1, 640)`, `Math.Clamp(height, 1, 480)`) AND overwrites `root.Size = size` (shrinking the OS window back to `<= 640×480` even if `project.godot` sets `window_*_override`) | Supported **only by editing project-local `project.godot`** `[display]` settings with no script calling `Graphics.resize_screen` (requires user approval via `core.settings.project.targetFiles.edit`). |

**Hard rule**: Never use `Graphics.resize_screen(width, height)` for widescreen (such as `1024×416`)—both `rmva-native` and `rmva-godot` silently ignore/clamp sizes above `640×480` (e.g. `1024×416` becomes `640×416`). Widescreen is only supported on `rmva-godot` via project-local `project.godot`:

```ini
[display]
window/size/viewport_width=1024
window/size/viewport_height=416
window/size/window_width_override=1024
window/size/window_height_override=416
window/stretch/mode="viewport"
; For 1:1 pixel rendering, adjust or remove window/stretch/scale_mode="integer" as needed.
```

## 4. Capability Map by Role (Note Role Boundaries)

PM's catalog is intentionally read-only + coordination (`task.dispatch`, `task.read`, etc.); specialist/QA tools below are granted to their respective roles and will return `not_granted` if PM tries to invoke them directly.

- **PM (`core.pm`) — Read-only & Coordination**:
  - Reads: `project.context`, `map.collection.read`, `map.read`, `map.tiles.read`, `rmva-support.map.authoring.read`, `rmva-support.map.regions.read`, `rmva-support.event.pages.read`, `rmva-support.event.graph.read`, `rmva-support.database.read`, `rmva-support.database.commands.read`, `core.scripts.files.list/read`, `core.scripts.search`, `core.scripts.order.read`, `core.settings.project.files.list/read`, `core.runtime.preflight/status/evidence`, `core.image.inspect`, `core.pluginWorkspace.list/listFiles/readFile/search`, `verify.listRunners`.
  - Batch reads in 1 turn: `core.workspace.code.run` (read-only QuickJS sandbox; supports all project-scoped read tools including `rmva-support.*`).
  - PM does **not** have `core.project.save`, `core.runtime.launch`, `core.runtime.stop`, or edit tools—delegate those to `rmva-support.programmer` or `rmva-support.qa`.
- **Planner (`rmva-support.planner`) — Read-only Analysis**:
  - Adds `core.project.analysis.run`, `core.project.analysis.batch` for multi-map event auditing.
- **Artist (`rmva-support.artist`) — Visual Assets, Tilesets & Map Painting**:
  - Canvas workflows: `rmva-scene-interior`, `rmva-scene-outdoor`, `rmva-walking-h3-e2e` (one-click end-to-end H3 INT8 walking sheet), `walking-preset` (H3 subgraph preset), `rmva-walking-canonical` (post-processing chain), `rmva-tilemap` via `canvas.applyGraphSpec` / `canvas.insertWorkflow` → `canvas.landOutput(commit: true)`. (The legacy image-model `rmva-walking-fast` workflow is retired.)
  - Tileset binding & painting: `rmva-support.tileset.bindSheet` (`defaultBlocked: false` for floor `A5`, `true` for walls/props `B`/`C`) → `rmva-support.tileset.labelPrefabs` → `rmva-support.tileset.stampLayout` / `rmva-support.tileset.stampPrefab` (requires `.tileset.json` sidecar produced by `tilesetPack`).
- **Programmer (`rmva-support.programmer`) — Logic, Scripts, Save & Runtime**:
  - Map & regions: `rmva-support.map.authoring.apply`, `rmva-support.map.regions.{apply,fill,rectangle}`.
  - Events & database: `rmva-support.events.read/validate`, `rmva-support.event.graph.apply`, `rmva-support.eventCondition.edit`, `rmva-support.eventGraphic.edit`, `rmva-support.database.edit/validate`, `rmva-support.database.commands.edit`.
  - Ruby scripts: `core.scripts.prepare` → `core.scripts.files.edit` / `core.scripts.order.{insert,move,rename,delete}` → `core.scripts.package`.
  - Target/engine files (user-approved last resort): `core.settings.project.targetFiles.edit`.
  - Persistence & runtime: `core.project.save`, `core.runtime.*`, `core.image.inspect`.
- **Writer (`rmva-support.writer`) — Dialogue Copy**:
  - `rmva-support.events.read`, `rmva-support.dialogue.edit`, `rmva-support.events.validate`.
- **QA (`rmva-support.qa`) — Independent Verification & Live Playtest**:
  - Static & simulation: `rmva-support.map.authoring.read` (`playability`), `rmva-support.events.read/validate/simulate`, `verify.listRunners`, `verify.runUnit`, `verify.runE2E`.
  - Live runtime playtest: `core.runtime.preflight`, `core.runtime.targets.select`, `core.runtime.launch({ targetId, targetRevision, skipSave: true })`, `core.runtime.status/evidence/stop`, `verify.computerUse.{status,acquire,step,release,emergencyStop}`, `core.image.inspect`, `review.result`.

## 5. Window Matching & Computer Use Rules (QA Live Playtest)

- **Window matching**: `runtime_capture_window` / `runtime_send_window_input` filter visible OS windows by `pid` (matching the launched process **and its descendant child processes**, since Godot console launchers spawn a child window process) AND optional case-insensitive substring `windowTitle`.
  - Prefer passing `{ pid, jobId, reason }` to `verify.computerUse.acquire` and **omit `windowTitle`** unless disambiguating—passing a mismatched `windowTitle` (such as `"Release"` or `"RGSS-Godot(DEBUG)"` without the space when the actual title is `"RGSS-Godot (DEBUG)"` or `"Medot Game"`) causes `No visible window matched target (pid=Some(...), title=Some("..."))`.
  - Error `No visible window matched target (pid=Some(...), title=None)` means either the process tree has not yet opened a visible window (wait 1500–3000ms after `launch` before capturing), the process has already exited/crashed, or an older backend binary without descendant-PID matching missed a launcher's child window (in that fallback case, acquiring with `windowTitle: "RGSS-Godot (DEBUG)"` without `pid` disambiguates).
  - Note: `verify.computerUse.status` only echoes the `target` object originally passed to `acquire` (it does not populate `windowTitle` if you omitted it); the actual matched window title and window PID are returned in the first `screenshot` step result.
- **Verify input capabilities incrementally before scripting around them**:
  1. Call `verify.computerUse.status` and run a minimal `wait` (1500–3000ms) + `screenshot` step first to confirm the target window is visible and capturable.
  2. The built-in Windows provider (`core.native-window-capture`) declares `wait`, `screenshot`, `keyPress` (with `holdMs`/`repeat`), `click`, and `typeText` via `runtime_send_window_input`. Test one `keyPress` (e.g. `["Enter"]`) + `screenshot` to confirm input takes effect on the current editor build before running longer sequences (if `runtime_send_window_input` reports `Command not found`, the desktop Tauri Rust backend needs a rebuild/restart).
  3. If `keyPress` returns unsupported or fails against a window, stop and report the capability gap—**never write dirty autostart Ruby hooks** (unpacked scripts are not loaded unless `core.scripts.package` runs, and mistimed `Scene_Title#start` hooks cause double scene transitions that are harder to debug than missing input).

## 6. RGSS3 Ruby 1.9.2 Script Compatibility (No `Module#prepend`)

- Vanilla RGSS3 (`Game.exe`) runs **Ruby 1.9.2**, where `Module#prepend` does **not exist** (`Module.method_defined?(:prepend) == false`).
- Do **not** wrap `prepend` in `rescue Exception; nil` inside `Custom_Patch.rb`: the swallowed `NoMethodError` lets the game boot normally while every hook silently never runs.
- Canonical fix: hook RGSS3 classes with **`alias_method` chaining** guarded against double-aliasing by a flag/constant, and **never** swallow hook errors with `rescue Exception; nil` (see `role-programmer` `references/tool-contracts.md`).

## 7. Common Pitfalls to Avoid

1. **Always pass `skipSave: true` for QA `core.runtime.launch`**: QA is read-only; omitting `skipSave: true` fails with `write_permission_required`.
2. **Never leave `playerStart` on tile ID `0`**: In RMVA, tile `0` carries passability flag `16` (skip); an all-zero cell blocks movement completely.
3. **Never confuse `data/` with `RMProject/Data/`**: Always check `resolvedPath`.
4. **Never guess tool IDs or revisions**: Use `capability.search({ query, includeSchema: true })` (supports multi-word keywords and wildcards like `rmva-support.tileset.*`) and read fresh revisions before edits.
5. **Never use `Module#prepend` in RGSS3 scripts**: Ruby 1.9.2 lacks it; use guarded `alias_method` chaining and never `rescue Exception; nil` around hooks.
