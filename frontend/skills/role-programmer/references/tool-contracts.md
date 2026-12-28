# RMVA Programmer — High-Frequency Tool Contracts & Gotchas

Quick reference for the exact arguments, return shapes, and common validation errors of RMVA programmer tools. All `codeModeOnly` tools listed below MUST be called via `await call('<capabilityId>', args)` inside `core.workspace.code.run` (pass `allowEdits: true` for writes).

## 1. `rmva-support.database.read` (`codeModeOnly`)

- **Summary mode (counts only)**: `{ summaryOnly: true }` — **never** combine `summaryOnly: true` with `fields` or `table` (combining them throws `"Summary does not take fields"`).
- **Table mode**: `{ table: "actors" | "skills" | "items" | "weapons" | "armors" | "enemies" | "troops" | "states" | "animations" | "tilesets" | "common_events" | "system", offset?: number, limit?: number }`.
- **Return shape**: `{ table, rows: [ [id, rowObject], ... ], total, offset, revision }`.
  - Notice `rows` is an array of `[id, object]` tuples (not plain objects). Iterate with `for (const [id, row] of r.rows) { ... }`.
  - Always capture `r.revision` and pass it as `expectedRevision` to `rmva-support.database.edit`.
- **Persistence & validation baseline**: `rmva-support.database.row.create` and `rmva-support.database.edit` only change editor memory until `core.project.save` is called—always save to commit to `RMProject/Data/*.rvdata2`. `rmva-support.database.validate` may return `ok: false` because of pre-existing stock rows (e.g. a blank `common_events.name`); inspect errors specifically for the modified table/row instead of treating a global `ok: false` blindly as a blocker.

## 2. `rmva-support.event.pages.read` (`codeModeOnly`) & `rmva-support.events.read`

- **`rmva-support.event.pages.read`**: Requires **both** `mapId` (string or integer ID, e.g. `"1"`) AND `eventId` (e.g. `"EV_CLAUDE"` or numeric string). Omitting `eventId` fails with `"eventId: missing"`.
- **Discovering event IDs on a map first**: Call `rmva-support.map.authoring.read({ mapId })` — its `events` array lists every event's `eventId`, `x`, `y`, `name`, and `pages` summary.
- **`rmva-support.eventGraphic.edit`**: Sets visible sprite/tile graphic on an event page (`mapId`, `eventId`, `pageIndex`, `expectedRevision`, `characterName`, `characterIndex`, `direction`, `pattern`).
  - Rule for `characterName`: safe only if `<characterName>.png` exists in `RMProject/Graphics/Characters/` OR in the installed RMVA RTP; otherwise `Spriteset_Map#create_characters` crashes with a black screen at runtime. A non-empty `characterName` missing from both (e.g. `"Object"`) is a known black-screen cause. Single-character sheets prefixed with `$` (e.g. `$claude-4dir-walk`) use `characterIndex: 0`.
- **`rmva-support.eventCondition.edit`**: Edits Switch 1 conditions with exact `expectedRevision`.

## 3. `rmva-support.event.graph.*` vs `rmva-support.database.commands.*`

- **Map event pages**: Use `rmva-support.event.graph.catalog`, `rmva-support.event.graph.read`, `rmva-support.event.graph.apply`, and `rmva-support.event.graph.setTrigger`.
- **Common events & troop battle pages**: Use `rmva-support.database.commands.catalog`, `rmva-support.database.commands.read`, and `rmva-support.database.commands.edit`. Passing `common-*` to `rmva-support.event.graph.*` is rejected.

## 4. `rmva-support.map.authoring.read` / `apply` (`codeModeOnly`)

- `rmva-support.map.authoring.read({ mapId })` returns map dimensions, `tilesetId`, `parallaxName`, `playerStart`, `playability` diagnostics, `events`, and `revision`.
- `rmva-support.map.authoring.apply` requires `expectedRevision` and supports map properties, `playerStart`, and creating/moving/deleting events.
- **Walkability rule**: `tileId === 0` carries RMVA passability flag `16` (skip) and blocks player movement completely. Never place `playerStart` on an unpainted ocean or `tileId === 0` cell.

## 5. `core.scripts.*` (`RMProject/Data/Scripts.rvdata2`)

- **Real tool names** (there is NO `rmva-support.scripts.list` and NO `core.scripts.order.delete`):
  - `core.scripts.prepare` — unpack `RMProject/Data/Scripts.rvdata2` into `RGSS/GameScripts/` (`godot-rmva`) or `GameScripts/` (pure RMVA) if not yet unpacked.
  - `core.scripts.files.list` (returns `file`, `id`, `lines`, `bytes` per script), `core.scripts.order.read`, `core.scripts.search`, `core.scripts.files.read`, `core.scripts.files.diff`.
  - `core.scripts.files.edit` — **prefer `oldText` + `newText` exact-match replacement** (unique match validated on server, zero UTF-16 offset math; `start`/`end`/`replacement` remains supported for legacy callers).
  - `core.scripts.order.insert` — **supports optional `content`** to create and populate a new modular script file in ONE atomic call (`{ index, name, content, expectedOrderRevision }`).
  - `core.scripts.order.{move,rename,remove,include,save}`, `core.scripts.package` (repacks back into `RMProject/Data/Scripts.rvdata2`).
- **Modular coding rule**: Edit stock RGSS source files directly (`Scene_Map.rb`, `Game_Player.rb`, etc.) via `oldText`/`newText` when modifying existing classes, and put each independent system/cutscene in its own focused script file (`<= ~250–300` lines) via `core.scripts.order.insert({ ..., content })` instead of appending everything into a single `Custom_Patch.rb`.
- **RGSS3 runs Ruby 1.9.2 (NO `Module#prepend`)**: Vanilla `Game.exe` / RGSS300 does not have `Module#prepend` (`Module.method_defined?(:prepend) == false`). Wrapping `prepend` in `rescue Exception; nil` silently swallows `NoMethodError`, so hooks never run while the game boots normally. Prefer direct source edits; when hooking is needed, use guarded `alias_method` chaining and never swallow hook errors:

```ruby
unless Scene_Map.method_defined?(:medot_orig_update)
  Scene_Map.class_eval do
    alias_method :medot_orig_update, :update
    def update; medot_orig_update; medot_custom_update; end
  end
end
```

- **Resolution clamp**: Both `rmva-native` (RGSS300) and `rmva-godot` (`Scripts/Graphics.cs`) silently ignore/clamp `Graphics.resize_screen` above `640x480`; widescreen requires `rmva-godot` + `project.godot`.

## 6. Project Files (`core.settings.project.files.*`)

- `core.settings.project.files.list({ dir, limit })` and `core.settings.project.files.read({ path, offset, limit })`:
  - `dir: "graphics/Characters"` resolves under `RMProject/Graphics/Characters`.
  - `dir: "data"` resolves to Medot's editable JSON drafts (`data/1.map.json`, etc.).
  - `dir: ".medot"` lists `.medot/design-brief.md`, `.medot/canvas`, `.medot/verification`, etc.
- Always check `core.project.save` when persisting edits so Medot commits both JSON drafts and `RMProject/Data/*.rvdata2` atomically.
