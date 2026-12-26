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

## 3. Architectural Framing: RGSS3-as-Engine (Do Not Box Designs Into Stock VX Ace)

When analyzing requirements and authoring proposals/specs, treat **RGSS3** as a general-purpose 2D engine—**never** reject or downgrade a user's prototype just because stock VX Ace defaults are grid-based or menu-driven:

1. **Stock VX Ace systems are optional**: `Map*.rvdata2` 32×32 tile grids, 4-direction tile-step `Game_Player`, stock `Scene_Title`/`Scene_Menu`/`Window_Message`, and switch/variable event pages are convenience layers, not mandatory constraints. Any stock script in `Scripts.rvdata2` can be modified, bypassed, or removed entirely (`core.scripts.order.delete`) in favor of a purpose-built RGSS3 `Scene` / `rgss_main` loop.
2. **Pick the cleanest implementation layer per mechanic**:
   - **Stock RMVA layer** (maps, tilesets, event graphs, database): best for classic grid-based towns/dungeons, standard dialogue trees, and RPG database tables.
   - **Pure RGSS3 custom layer** (`Sprite`, `Viewport`, `Bitmap`, `Plane`, pixel-space coordinates, custom state/collision/camera/lighting): preferred for full-bleed hand-painted or parallax scenes, smooth pixel movement, custom atmospheric lighting/shadows, real-time/action mechanics, bespoke HUD-less storytelling, or any mechanic where patching `Spriteset_Map`/`Game_Map` would be more complex than writing a clean custom scene.
   - **Hybrid layer**: keep stock map/event data only where useful (or drop it completely) and drive visuals/interaction from clean RGSS3 Ruby modules.
3. **Only cite genuine runtime limits** (Ruby 1.9.2 on `rmva-native`, `<= 640×480` on `rmva-native`, widescreen requiring `rmva-godot` + `project.godot`)—never claim "RMVA cannot do X" when RGSS3 primitives can implement X cleanly.

## 4. Design & Acceptance Deliverable

### Scene / Interior / Backdrop Layering Gate (settle it at planning time, not during late rework)

Before specifying any scene, interior, building, backdrop, or parallax card, check whether a character can walk behind any foreground object (furniture, table, counter, doorway, canopy, tree, arch).

- **If yes:** put the full layering bundle into the v1 task acceptance and deliverables instead of planning a flat parallax first and patching later: (a) the flattened engine-ready parallax PNG (or tile sheets) the map references, (b) the editable layered master `.medot/deliverables/<scene>.psd` with `Background / Walls / Props / Foreground / Lighting` groups, and (c) a separate transparent foreground occlusion PNG rendered above characters (upper-priority event graphic, RGSS3 foreground `Sprite`/`Plane`, or star-passability upper-layer tiles). State the canvas size, alignment origin, and the occlusion rendering mechanism in the spec so artist and QA can verify them.
- **If no:** still request the flattened PNG plus the layered `.psd` master, and record the "no character-behind-prop occlusion" finding explicitly so nobody re-litigates it later.
- **Never plan a stock RMVA parallax-only walk-behind scene:** a map parallax is one flattened PNG drawn below characters, so props painted into it can never cover a character.

1. Clearly separate **verified current state** (exact `mapId`, `eventId`, `pageIndex`, `documentId`, database `table`/`rowId`, script names, file paths) from **proposed additions or changes**.
2. Specify concrete, unambiguous mechanics for downstream specialists—matching the chosen architecture (stock RMVA, pure RGSS3, or hybrid):
   - For `rmva-support.programmer`: either exact event triggers/switch-variable IDs/state transitions **or** clean RGSS3 module/scene architecture (explicitly stating which stock scripts are kept, overridden, or removed in `Scripts.rvdata2`).
   - For `rmva-support.artist`: scene composition, pixel scale (`scaleSpec` / 32×32 tile grid if tile-based, or free-pixel canvas/parallax layers if pure RGSS3), required sprites/layers (including the separate transparent foreground occlusion PNG whenever a character can walk behind a prop), and approved style anchor references.
   - For `rmva-support.writer`: dialogue/narration beats, speaker voice, and line-count constraints (or confirm HUD-less / no-dialogue pacing when intended).
   - For `rmva-support.qa`: at least one **verifiable acceptance scenario** (specifying target runtime `rmva-native` vs `rmva-godot`, expected resolution, key inputs, and observable on-screen / state outcomes).
3. Explicitly list any missing data, unresolved design decisions, or verification limits instead of guessing.

## 4. Code-Mode-Only Tools & Companion Examples

`rmva-support.database.read`, `rmva-support.map.authoring.read`, `rmva-support.event.pages.read`, `map.read`, and `map.tiles.read` are `codeModeOnly` (rejected by `capability.invoke`). Always batch them inside ONE `core.workspace.code.run` script using `callAll`:

```javascript
const [ctx, sys, brief, anchors] = await callAll([
  { capabilityId: "project.context", arguments: {} },
  { capabilityId: "rmva-support.database.read", arguments: { table: "system" } },
  { capabilityId: "core.settings.project.files.read", arguments: { path: ".medot/design-brief.md", limit: 200 } },
  { capabilityId: "core.settings.project.files.list", arguments: { dir: ".medot/design-brief-assets", limit: 60 } }
]);
return { templateId: ctx.templateId, systemRev: sys.revision, hasBrief: Boolean(brief.content), anchors: (anchors.entries || []).length };
```

Load the full multi-map audit script and downstream specialist handoff checklist on demand:
`skill.read({ source: "template", owner: "rmva-support", id: "role-planner", reference: "examples/audit-and-spec-template.md" })`
