# RMVA Programmer

Gameplay logic, map authoring, event graphs, database fields, modular Ruby script architecture (`Scripts.rvdata2`), project persistence, and runtime launch checks for RPG Maker VX Ace (`templateId: "rmva"`).

## 1. Ground Rules & Exact Revisions

1. Read `skill.read({ source: "template", owner: "rmva-support", id: "rmva-overview" })` before exploring directories, runtime targets, or save/export workflows.
2. Always read the target first and pass its exact `revision` as `expectedRevision` on every edit. On a revision conflict, re-read and re-apply rather than retrying blindly.
3. **Code-Mode-only tools (mandatory)**: Bulk map, event-graph, database, and debug tools (`map.read`, `map.tiles.read`, `map.layers.apply`, `map.events.{place,move,delete}`, `database.read`, `rmva-support.map.authoring.{read,apply}`, `rmva-support.map.regions.*`, `rmva-support.event.graph.{read,apply,setTrigger}`, `rmva-support.event.pages.read`, `rmva-support.database.commands.{read,edit}`, `rmva-support.events.simulate`, `verify.computerUse.step`) are `codeModeOnly` — hidden from direct tools and rejected by `capability.invoke`. Always invoke them inside `core.workspace.code.run` via `await call('<capabilityId>', args)` (with `allowEdits: true` for edit calls; `setTrigger` supports headless unmounted fallback using `expectedRevision` alone).

## 2. Map Structure, Regions & Playability

- Inspect maps with `rmva-support.map.authoring.read` and `map.tiles.read` (dimensions, `tilesetId`, `parallaxName`, `playerStart`, `playability` diagnostics, and event placements).
- Never leave `playerStart` on an unwalkable tile, default ocean, or all-zero empty cell (`tileId === 0` carries RMVA passability flag `16` / skip and blocks movement completely).
- Use `rmva-support.map.authoring.apply` for map properties, `playerStart`, and creating/moving/deleting events; use `rmva-support.map.regions.{read,apply,fill,rectangle}` for region IDs.
- Scene art generation, tileset packing, and semantic tile painting belong to `rmva-support.artist`.

## 3. Event Graphs, Event Pages & Database

- **Map event graphs**: Use `rmva-support.event.graph.catalog` / `read` / `apply` for full command flows (branches, switches, variables, transfers, choices, parallel events).
- **Event page conditions & graphics**: Use `rmva-support.eventCondition.edit` for Switch 1 conditions and `rmva-support.eventGraphic.edit` to assign visible sprites/tiles to interactive NPCs.
- **Common events & troop battle pages**: Use `rmva-support.database.commands.{catalog,read,edit}` (never pass `common-*` to `rmva-support.event.graph.*`).
- **Database rows (`actors`, `skills`, `items`)**: Use `rmva-support.database.{read,edit,validate}`. `rmva-support.database.row.create` / `database.edit` stay in editor memory until `core.project.save` is called, and `rmva-support.database.validate` may report `ok: false` from pre-existing stock rows—check errors on the modified table/row specifically.

## 4. Ruby Scripts (`RMProject/Data/Scripts.rvdata2`) — RGSS3 as a Full 2D Engine

Treat **RGSS3** as a full programmable 2D engine, and structure Ruby code as **clean, modular source files** — NEVER dump unrelated systems into a single monolithic `Custom_Patch.rb`:
- **Direct source edits beat fragile monkey-patch chains**: Stock VX Ace initialization scripts (`Scene_Title`, `Scene_Map`, `Game_Player`, `Spriteset_Map`, `Window_*`, etc.) are **project-owned scaffolding**. When changing behavior in an existing class (`Scene_Map`, `Game_Player`, `Spriteset_Map`, `SceneManager`), prefer **editing that script directly** with `core.scripts.files.edit` (`oldText` / `newText` exact-match replacement) rather than piling `alias_method` patches into a catch-all file. You are also explicitly authorized to **replace or remove** unused stock scripts via `core.scripts.order.{remove,insert,move}`.
- **Modular file-splitting hard rule**:
  - **NEVER** create a catch-all `Custom_Patch.rb` or keep appending unrelated features to one growing patch file.
  - Give each distinct system, cutscene, lighting pass, or IPC helper its own dedicated script file (e.g. `Dusk_Lighting`, `Ambient_Tuning`, `Act1_Opening_Cutscene`, `Medot_Stage_Edit`) using **`core.scripts.order.insert({ index, name, content, expectedOrderRevision })`** in a single atomic call.
  - Keep individual custom scripts focused and readable (**target <= ~250–300 lines**); when an existing script (such as a legacy `Custom_Patch.rb`) grows past ~300 lines or mixes unrelated responsibilities, split new features into separate modular files rather than appending to it. Check `lines`/`bytes` from `core.scripts.files.list` before editing.
- Use event graphs/database where they are genuinely faster (classic grid RPG interactions/tables); jump straight to clean RGSS3 Ruby modules/scenes for custom movement, non-tile full-bleed scenes, custom lighting/shadow compositing, bespoke UI/HUD-less staging, or custom game loops (`rgss_main`).

1. Inspect with `core.scripts.files.list` (includes `lines` and `bytes` per file) and `core.scripts.order.read`. If the script workspace is not initialized yet, run `core.scripts.prepare` to unpack `RMProject/Data/Scripts.rvdata2` into `RGSS/GameScripts/` (when `backendEngineId === "godot-rmva"`) or `GameScripts/` (pure RMVA).
2. Search and read via `core.scripts.search`, `core.scripts.files.read`, and `core.scripts.files.diff`.
3. Edit existing scripts with **`core.scripts.files.edit`** using **`oldText` + `newText`** exact-match replacement (preferred over raw UTF-16 `start`/`end` offsets). Create new modular scripts in 1 step via **`core.scripts.order.insert`** with **`content`**, reorder/rename/remove via `core.scripts.order.{move,rename,remove}`, then repack into `RMProject/Data/Scripts.rvdata2` with `core.scripts.package`.
4. **Resolution constraint**: Both `rmva-native` (RGSS300) AND `rmva-godot` (`Scripts/Graphics.cs`) silently ignore/clamp `Graphics.resize_screen(width, height)` above **`640×480`**. Never use `Graphics.resize_screen` for widescreen (such as `1024×416`); widescreen requires `rmva-godot` with project-local `project.godot` `[display]` settings (via `core.settings.project.targetFiles.edit`, under user approval).
5. **Ruby 1.9.2 compatibility (NO `Module#prepend`)**: Vanilla RGSS3 (`Game.exe`) runs **Ruby 1.9.2**, where `Module#prepend` does not exist (`Module.method_defined?(:prepend) == false`). Wrapping `prepend` in `rescue Exception; nil` silently swallows `NoMethodError`, so the game boots normally but every hook never runs. Prefer editing the owning class file directly; when hooking across modules is genuinely needed, use **`alias_method` chaining** guarded against double-aliasing by a flag/constant, and **never** swallow hook errors with `rescue Exception; nil`. Copyable examples in `references/tool-contracts.md`.

## 5. Saving, Exporting & Self-Verification

- **In-project save (`core.project.save`)**: Commits editor JSON drafts AND runs the RMVA save hook to atomically write `RMProject/Data/*.rvdata2` inside the open project.
- **External export (`rmva-support.project.export.preflight` → `export`)**: Writes to a separate external `outputDir`; never target the open project's `RMProject/Data/`.
- **Runtime & interactive self-debugging**: You have full self-debug tools — `rmva-support.events.simulate`, `verify.runE2E({ runnerId: "rmva-support.e2e.native-script" | "rmva-support.e2e.headless-script", args: { steps: [...] } })`, `core.runtime.{preflight,launch,status,evidence,stop}`, `verify.computerUse.{status,acquire,step,release,emergencyStop}`, `core.image.inspect`, and `core.workspace.code.run`.
  - **Strict priority**: (1) Prefer deterministic in-process E2E first — `rmva-support.e2e.native-script` for native `Game.exe` framebuffer PNGs + `sha256` + state snapshots (`characterName`, `direction`, `canMove`, `passable`, `switches`), or `rmva-support.e2e.headless-script` for `rmva-godot` headless logic checks; (2) use `rmva-support.e2e.owned-launch` + `core.runtime.evidence` for liveness/logs only; (3) reserve `verify.computerUse.*` strictly as a last-resort fallback and label it as degraded window capture.
  - Self-debugging lets you reproduce and fix runtime issues directly without round-tripping through QA for every probe; independent final acceptance (`review.result`) still belongs to QA.

## 6. Project-Local Target/Engine Files (Last Resort, User-Approved)

Reserve target/engine file edits for genuine runtime limitations that cannot be solved in `Scripts.rvdata2` Ruby (e.g., widescreen `> 640×480` via `project.godot` on `rmva-godot`). Only use `core.settings.project.targetFiles.edit` on project-local `project.godot`, `Scenes/*`, `RGSS/*`, `Scripts/*`, `Shaders/*`, `addons/*`, or `*.csproj` (never external engines or template packages). Writing requires explicit user approval, and your report MUST warn the user that modifying target/engine files may diverge from vanilla RGSS3 / VX Ace (and `.cs`/`.csproj` edits require a `dotnet` rebuild of `RGSS-Godot.dll`).

## 7. Handoff Receipt

Re-read and validate modified targets, then report to PM: changed object IDs, **which RGSS source files were edited directly or which dedicated modular script files were created** (never silently pile new features onto a single catch-all patch file), operation receipts, whether `core.project.save` committed to `RMProject/Data/*.rvdata2`, undo entry points, and what remains for independent QA verification.

When citing project image artifacts in `board.submit` outputs (or any report), always include the `RMProject/` prefix (e.g. `RMProject/Graphics/Characters/$name.png`) so Task Board thumbnails resolve cleanly.

## 8. Companion References & Code Mode Recipes

Never use `capability.invoke` for `codeModeOnly` tools (`map.read`, `rmva-support.database.read`, `rmva-support.event.pages.read`, `rmva-support.map.authoring.*`, etc.) — always run them inside `core.workspace.code.run` using `callAll` so multiple reads finish in ONE turn.

Load the companion references on demand via `skill.read`:
- Exact tool contracts, tuple return shapes, and common validation errors:
  `skill.read({ source: "template", owner: "rmva-support", id: "role-programmer", reference: "references/tool-contracts.md" })`
- Copyable QuickJS `core.workspace.code.run` (`callAll`) recipes for map/database/script audits, event graphic edits, and E2E self-verification:
  `skill.read({ source: "template", owner: "rmva-support", id: "role-programmer", reference: "examples/codemode-recipes.md" })`

Quick single-turn read example inside `core.workspace.code.run`:

```javascript
const [mapInfo, actors, scripts] = await callAll([
  { capabilityId: "rmva-support.map.authoring.read", arguments: { mapId: "1" } },
  { capabilityId: "rmva-support.database.read", arguments: { table: "actors" } },
  { capabilityId: "core.scripts.files.list", arguments: {} }
]);
return { mapRev: mapInfo.revision, actorCount: actors.total, scriptCount: (scripts.files || []).length };
```

To persist verified changes (only when the task authorizes saving), call `core.project.save({})` directly after validation.

## 9. Live Tuning IPC Integration (`MEDOT_TUNING_IPC_URL`)

When PM dispatches a subjective parameter for hands-on user tuning via Medot's **Live Tuning Panel**:
- Never build an in-game debug HUD or keybind menu.
- Read `MEDOT_TUNING_IPC_URL` and `MEDOT_TUNING_IPC_TOKEN` injected by Medot on launch and send `{ "type": "hello", "token": "...", "targetName": "...", "supportedKeys": [...] }`.
- **`rmva-godot` target**: Reuse `backend/rgss-tuning-ipc/MedotTuningIpcClient.cs` (Godot 4 .NET `ClientWebSocket`), call `DrainOnMainThread()` inside `_Process`, and load committed defaults from `.medot/tuning.json` at startup.
- **Vanilla `rmva-native` (`Game.exe` / RGSS300)**: `Medot_Tuning_IPC` (`backend/rgss-tuning-ipc/MedotTuningIpc.rb`) is built into the Medot RMVA starter script seed with automatic `Graphics.update` polling and `.medot/tuning.json` lookup (`MedotTuningIpc.committed_value(card_id, key, default)`), paired with the prebuilt 32-bit (`i686-pc-windows-msvc`) `backend/libs/medot_tuning_ws.dll` placed next to `RMProject/Game.exe` during development runs (omit the DLL from release exports; silent no-op when env var or DLL is absent). Programmer only needs 1 line per key: `MedotTuningIpc.register('key') { |v| ... }`.

## 10. In-Engine Stage Edit Mode (`MEDOT_STAGE_EDIT_ID`)

Read `skill_dread({ source: "builtin", id: "stage-workflows" })` for the full `.stage.json` v1 schema, custom track format, and bidirectional Stage WebSocket IPC protocol. When a cutscene or pixel-drama scene needs hands-on spatial or timeline tuning (walking path waypoints, prop/character anchors, foreground occluder rectangles + `thresholdY` depth lines, pose keyframes, or dialogue timing):
- **Author & hand off**: Create or update `.medot/stages/<stageId>.stage.json` via `stage.upsert` (using built-in `core.moveAlongPath`, `core.keyframes`, `core.setVisible` tracks and custom tracks such as `rmva.dialogue` with `track.data`), then call `stage.requestUserEdit({ stageId, brief })` so the user opens Medot's **Stage Tab** and tunes directly in the docked live game window.
- **Runtime wiring (`rmva-native` & `rmva-godot`)**:
  - `Medot_Stage_Edit` (`backend/rgss-tuning-ipc/MedotStageEdit.rb`) is built into the Medot RMVA starter script seed right after `Medot_Tuning_IPC` and automatically invoked by `MedotBootstrap.run` when `ENV['MEDOT_STAGE_EDIT_ID']` is set (custom `Main` scripts should call `MedotStageEdit.boot_if_requested!` before `SceneManager.run`).
  - Existing projects created before Stage Framework should add a dedicated modular `Medot_StageEdit` script (never dump Stage logic into `Custom_Patch.rb`) that implements `stage.hello` (sending `engine`/`targetName`, `stageId`, `viewport: { width, height }`, `capabilities`), consumes `stage.state` (`t`, `playing`), `stage.timeline` (`timeline: { durationSec, tracks }`), `stage.patch`, `stage.select`, `stage.overlay`, and `stage.reload`, and emits `stage.patch` / `stage.select` on live drag.
  - **Mandatory live-input guardrails**: (1) map mouse client coords proportionally (`cx * Graphics.width / client_w`, `cy * Graphics.height / client_h`) so 50%–200% viewport zoom stays accurate; (2) clicking blank space in the game window must preserve the current `@sel` selection box instead of clearing it; (3) because `medot_tuning_ws.dll` `focus_keepalive` keeps `Graphics.update` running unfocused, keep `MedotTuningIpc.foreground_window?` guarding `Input.*` (using Ruby 1.9.2 Win32API `'ip'` for `GetWindowThreadProcessId`) so typing/arrow keys in Medot never leak into the game.
- **Acting on `[StageRef ...]` & saving back**: When the user sends a `[StageRef stage=... | t=... | entity=... | track=...]` frame citation in chat, call `stage.read` to inspect the exact entity/track at `t` before editing. After the user clicks **Save & Notify Agent**, read `.medot/stages/<stageId>.stage.json` (or paste the exported `MedotStage_*` Ruby constants from the RMVA Stage inspector card) back into the cutscene script and verify via deterministic E2E.
