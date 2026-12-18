# RMVA Programmer — High-Frequency Tool Contracts & Gotchas

Quick reference for the exact arguments, return shapes, and common validation errors of RMVA programmer tools. All `codeModeOnly` tools listed below MUST be called via `await call('<capabilityId>', args)` inside `core.workspace.code.run` (pass `allowEdits: true` for writes).

## 1. `rmva-support.database.read` (`codeModeOnly`)

- **Summary mode (counts only)**: `{ summaryOnly: true }` — **never** combine `summaryOnly: true` with `fields` or `table` (combining them throws `"Summary does not take fields"`).
- **Table mode**: `{ table: "actors" | "skills" | "items" | "weapons" | "armors" | "enemies" | "troops" | "states" | "animations" | "tilesets" | "common_events" | "system", offset?: number, limit?: number }`.
- **Return shape**: `{ table, rows: [ [id, rowObject], ... ], total, offset, revision }`.
  - Notice `rows` is an array of `[id, object]` tuples (not plain objects). Iterate with `for (const [id, row] of r.rows) { ... }`.
  - Always capture `r.revision` and pass it as `expectedRevision` to `rmva-support.database.edit`.

## 2. `rmva-support.event.pages.read` (`codeModeOnly`) & `rmva-support.events.read`

- **`rmva-support.event.pages.read`**: Requires **both** `mapId` (string or integer ID, e.g. `"1"`) AND `eventId` (e.g. `"EV_CLAUDE"` or numeric string). Omitting `eventId` fails with `"eventId: missing"`.
- **Discovering event IDs on a map first**: Call `rmva-support.map.authoring.read({ mapId })` — its `events` array lists every event's `eventId`, `x`, `y`, `name`, and `pages` summary.
- **`rmva-support.eventGraphic.edit`**: Sets visible sprite/tile graphic on an event page (`mapId`, `eventId`, `pageIndex`, `expectedRevision`, `characterName`, `characterIndex`, `direction`, `pattern`).
  - Rule for `characterName`: safe if `<characterName>.png` exists in `RMProject/Graphics/Characters/` OR in the installed RMVA RTP; otherwise `Spriteset_Map#create_characters` throws a black-screen error at runtime. Single-character sheets prefixed with `$` (e.g. `$claude-4dir-walk`) use `characterIndex: 0`.
- **`rmva-support.eventCondition.edit`**: Edits Switch 1 conditions with exact `expectedRevision`.

## 3. `rmva-support.event.graph.*` vs `rmva-support.database.commands.*`

- **Map event pages**: Use `rmva-support.event.graph.catalog`, `rmva-support.event.graph.read`, `rmva-support.event.graph.apply`, and `rmva-support.event.graph.setTrigger`.
- **Common events & troop battle pages**: Use `rmva-support.database.commands.catalog`, `rmva-support.database.commands.read`, and `rmva-support.database.commands.edit`. Passing `common-*` to `rmva-support.event.graph.*` is rejected.

## 4. `rmva-support.map.authoring.read` / `apply` (`codeModeOnly`)

- `rmva-support.map.authoring.read({ mapId })` returns map dimensions, `tilesetId`, `parallaxName`, `playerStart`, `playability` diagnostics, `events`, and `revision`.
- `rmva-support.map.authoring.apply` requires `expectedRevision` and supports map properties, `playerStart`, and creating/moving/deleting events.
- **Walkability rule**: `tileId === 0` carries RMVA passability flag `16` (skip) and blocks player movement completely. Never place `playerStart` on an unpainted ocean or `tileId === 0` cell.

## 5. `core.scripts.*` (`RMProject/Data/Scripts.rvdata2`)

- **Real tool names** (there is NO `rmva-support.scripts.list`):
  - `core.scripts.prepare` — unpack `RMProject/Data/Scripts.rvdata2` into `RGSS/GameScripts/` (`godot-rmva`) or `GameScripts/` (pure RMVA) if not yet unpacked.
  - `core.scripts.files.list`, `core.scripts.order.read`, `core.scripts.search`, `core.scripts.files.read`, `core.scripts.files.diff`.
  - `core.scripts.files.edit`, `core.scripts.order.{insert,move,rename,delete}`, `core.scripts.package` (repacks back into `RMProject/Data/Scripts.rvdata2`).
- **Resolution clamp**: Both `rmva-native` (RGSS300) and `rmva-godot` (`Scripts/Graphics.cs`) clamp `Graphics.resize_screen` to `<= 640x480`.

## 6. Project Files (`core.settings.project.files.*`)

- `core.settings.project.files.list({ dir, limit })` and `core.settings.project.files.read({ path, offset, limit })`:
  - `dir: "graphics/Characters"` resolves under `RMProject/Graphics/Characters`.
  - `dir: "data"` resolves to Medot's editable JSON drafts (`data/1.map.json`, etc.).
  - `dir: ".medot"` lists `.medot/design-brief.md`, `.medot/canvas`, `.medot/verification`, etc.
- Always check `core.project.save` when persisting edits so Medot commits both JSON drafts and `RMProject/Data/*.rvdata2` atomically.
