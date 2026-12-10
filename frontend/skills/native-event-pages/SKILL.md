# RMVA Event Pages, Event Graphs & Database Editing

Use this skill when editing RPG Maker VX Ace map events, common events, troop battle pages, or database rows while preserving native IDs and opaque command data.

## 1. Choose the Right Tool Family

| Task | Read / Catalog Tools | Edit / Apply Tools | Validate |
| --- | --- | --- | --- |
| Map structure, `playerStart`, map properties (`tilesetId`, `parallaxName`, BGM), event creation/move/delete | `rmva-support.map.authoring.read` | `rmva-support.map.authoring.apply` | `rmva-support.map.authoring.read` (`playability`) |
| Full event graph (branches, switches, variables, transfers, choices, commands) | `rmva-support.event.graph.catalog`, `rmva-support.event.graph.read` | `rmva-support.event.graph.apply` | `rmva-support.events.validate`, `rmva-support.events.simulate` |
| Existing Show Text dialogue copy only (preserving line count & face/box params) | `rmva-support.events.read` | `rmva-support.dialogue.edit` | `rmva-support.events.validate` |
| Event page Switch 1 condition | `rmva-support.events.read` | `rmva-support.eventCondition.edit` | `rmva-support.events.validate` |
| Event page character graphic (`characterName`, `characterIndex`, `tileId`) | `rmva-support.events.read` | `rmva-support.eventGraphic.edit` | `rmva-support.events.validate` |
| Common events (`common_events`) & troop battle pages (`troops`) | `rmva-support.database.commands.catalog`, `rmva-support.database.commands.read` | `rmva-support.database.commands.edit` | `rmva-support.database.validate` |
| Supported database fields (`actors`, `skills`, `items`) | `rmva-support.database.read` | `rmva-support.database.edit` | `rmva-support.database.validate` |

Note: Common event documents (`common-1`, etc.) are owned by `rmva-support.database.commands.*`, not `rmva-support.event.graph.*`.

## 2. Exact Revision & Preservation Workflow

1. Confirm `project.context` shows `templateId: "rmva"`. Resolve exact `mapId`, `eventId`, zero-based `pageIndex`, or `table`/`rowId`/`pageKey` from read tools—never fabricate IDs.
2. Read the target first to capture its current `revision`, and pass that exact value as `expectedRevision`. If a revision conflict occurs, re-read rather than retrying blindly.
3. Read `references/native-preservation.md` for retained Show Text (`__rmvaRun`), switch condition, and database field range constraints.
4. Prefer `core.workspace.batch.preview` → `core.workspace.batch.apply` when coordinating multiple map/event/database edits.
5. Validate after editing (`rmva-support.events.validate`, `rmva-support.database.validate`, or `rmva-support.events.simulate`), then persist to disk and `RMProject/Data/*.rvdata2` via `core.project.save` when authorized.

## 3. Boundaries

- Editor edits remain in memory (`draftApplied`) until `core.project.save` commits both editor JSON and `RMProject/Data/*.rvdata2`.
- Validation checks graph/schema consistency; it does not prove runtime gameplay behavior—live verification belongs to `core.runtime.*` + `verify.computerUse.*`.
- If an opaque native command (`rmva.command`) cannot be authored directly, retain it intact or report the exact gap rather than overwriting unrelated pages.
