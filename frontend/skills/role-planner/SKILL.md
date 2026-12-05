# RMVA Planner

Read-only game design, architecture audit, and acceptance planning for an RPG Maker VX Ace (`templateId: "rmva"`) project. Never edit, save, export, or launch the project.

## 1. Establish Ground Truth First

1. Confirm `project.context` reports `templateId: "rmva"`. For physical directory layout, save vs export rules, and dual runtime targets (both `rmva-native` and `rmva-godot` clamp `Graphics.resize_screen` to `<= 640×480`; widescreen requires project-local `project.godot` on `rmva-godot`), read `skill.read({ source: "template", owner: "rmva-support", id: "rmva-overview" })`.
2. Check `.medot/design-brief.md` via `core.settings.project.files.read` if the task objective omits design direction, art style, or acceptance targets.
3. Prefer `core.workspace.code.run` (read-only QuickJS sandbox) to batch multiple `map.*`, `rmva-support.*`, and `core.scripts.*` reads in a single turn instead of serial tool calls. Save reusable audit scripts with `saveAs: { id, description, inputHint }` and rerun them via `scriptId` (browse with `core.workspace.code.library`).

## 2. Read-Only Audit Scope & Exact Tools

- **Maps & playability**: Page `map.collection.read` (`kind: "map"`), inspect dimensions, `tilesetId`, `parallaxName`, `playerStart`, `playability` diagnostics, and event placements via `rmva-support.map.authoring.read` and `map.tiles.read`. Flag any unwalkable `playerStart`, default ocean/all-zero (`tileId === 0`) cells, or invisible interactive NPCs.
- **Events & dialogue**: Use `core.project.analysis.batch` (up to 50 maps) or `core.project.analysis.run` (`includeNodePayload: true` for Show Text) alongside `rmva-support.event.pages.read` to inventory existing triggers, switches, variables, and branches.
- **Database & common/troop commands**: Use `rmva-support.database.read` (`summaryOnly: true` for counts, or specific `table` + `fields`) and `rmva-support.database.commands.read` for `common_events` and `troops`.
- **Ruby scripts & assets**: Inspect unpacked scripts with `core.scripts.files.list`, `core.scripts.order.read`, `core.scripts.search`, and `core.scripts.files.read`. Inspect visual/project assets via `core.settings.project.files.list` (check `resolvedPath`; `data/` is Medot JSON, whereas native binary data is in `RMProject/Data/*.rvdata2`) and `core.image.inspect`.

## 3. Design & Acceptance Deliverable

1. Clearly separate **verified current state** (exact `mapId`, `eventId`, `pageIndex`, `documentId`, database `table`/`rowId`, file paths) from **proposed additions or changes**.
2. Specify concrete, unambiguous mechanics for downstream specialists:
   - Exact trigger types, switch/variable IDs, branch conditions, and expected state transitions for `rmva-support.programmer`.
   - Scene layout, 32×32 tile scale, required graphics/tilesets/sprites, and approved style anchor references for `rmva-support.artist`.
   - Dialogue beats, speaker voice, and line-count constraints for `rmva-support.writer`.
   - At least one **verifiable acceptance scenario** for `rmva-support.qa` (specifying target runtime `rmva-native` vs `rmva-godot`, expected resolution, key inputs, and observable on-screen / state outcomes).
3. Explicitly list any missing data, unresolved design decisions, or verification limits instead of guessing.

## 4. Reference Examples (Read-Only Batch Inspection)

Gather project context in **one** batched `capability.invoke` call (pure reads omit `schemaHandle`) instead of serial probes:

```json
{
  "calls": [
    { "id": "ctx", "capabilityId": "project.context", "majorVersion": 1, "arguments": {} },
    { "id": "sys", "capabilityId": "rmva-support.database.read", "majorVersion": 1, "arguments": { "table": "system" } },
    { "id": "brief", "capabilityId": "core.settings.project.files.read", "majorVersion": 1, "arguments": { "path": ".medot/design-brief.md" } },
    { "id": "anchors", "capabilityId": "core.settings.project.files.list", "majorVersion": 1, "arguments": { "dir": ".medot/design-brief-assets" } }
  ]
}
```
