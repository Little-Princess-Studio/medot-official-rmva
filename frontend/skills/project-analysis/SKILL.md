# RMVA Project Analysis

Use this skill for read-only inspection of an open RPG Maker VX Ace (`templateId: "rmva"`) project. Do not edit, save, export, launch the game, or initialize a script workspace while running analysis.

## 1. Establish Scope & Physical Paths

- Read `project.context` to confirm `templateId` is `rmva`. Use the open map or the map named by the user.
- Understand directory roots before interpreting file listings:
  - `core.settings.project.files.list({ dir: "data" })` lists **Medot editor JSON** (`data/maps`, `data/events`, `data/database`), NOT native `.rvdata2` files. Always check the returned `resolvedPath` field.
  - Native binary data lives in `RMProject/Data/*.rvdata2`; visual assets live in `RMProject/Graphics/*`; unpacked Ruby scripts live in `RGSS/GameScripts/` (when `backendEngineId === "godot-rmva"`) or `GameScripts/` (pure RMVA); RGSS-Godot runtime entry lives at `<project>/RGSS/main.rb` and `<project>/project.godot`.
- Use `capability.search({ query, includeSchema: true })` (supports multi-word queries and wildcards such as `rmva-support.tileset.*`) to discover tools, and prefer `core.workspace.code.run` (read-only QuickJS sandbox) to batch multiple `rmva-support.*` / `map.*` / `core.scripts.*` reads in a single turn.

## 2. Choose What to Read

- **Maps, playability & regions**: Page `map.collection.read` (keep `kind: "map"`). Use `rmva-support.map.authoring.read` for map properties (`tilesetId`, `parallaxName`, `playerStart`, `playability` diagnostics, event summaries), `map.tiles.read` for raw tile grids, and `rmva-support.map.regions.read` for region IDs.
- **Project-wide event counts**: Run `core.project.analysis.batch` in groups of up to 50 loaded map IDs (up to 512 distinct documents). Separate unloaded maps from maps with zero events.
- **Specific pages & dialogue**: Use `core.project.analysis.run` (up to 32 document IDs per map; set `includeNodePayload: true` for `rmva.text` content) or `rmva-support.events.read` / `rmva-support.event.graph.read`. For common events and troop battle pages, use `rmva-support.database.commands.read` with `table` (`common_events` | `troops`), `rowId`, and `pageKey`.
- **Database**: Use `rmva-support.database.read` with `{ summaryOnly: true }` for table counts, or pass `table` and `fields` to inspect specific rows. Keep raw row IDs distinct from display names.
- **Ruby scripts & runtime targets**: Use `core.scripts.files.list`, `core.scripts.order.read`, `core.scripts.search` (regex `query`), and `core.scripts.files.read` (exact tool name has plural `files`). Check `core.runtime.preflight` to see whether `rmva-native` and/or `rmva-godot` are configured and ready.
- **Visual assets**: Use `core.settings.project.files.list` (e.g. `dir: "graphics"`, `dir: "tilesets"`, `dir: ".medot/design-brief-assets"`) and `core.image.inspect` to view actual PNG dimensions and pixels.

## 3. Reporting Rules

- Report exact scope, IDs/revisions, file paths (`resolvedPath`), and line numbers.
- Distinguish editor JSON drafts from saved `RMProject/Data/*.rvdata2` and from live runtime behavior.
- Never claim a file or capability is missing solely from a truncated listing or from checking `data/` instead of `RMProject/Data/`.
