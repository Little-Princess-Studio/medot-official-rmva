# RMVA event pages and database rows

Use this skill for existing RPG Maker VX Ace event pages and supported actor, skill, or item fields. Keep native IDs and retained command data intact.

1. Confirm this is the open RMVA project. Resolve the map, event, and zero-based page index, then discover `rmva-support.events.read`, `.edit`, and `.validate`. For existing database rows, discover `rmva-support.database.read`, `.edit`, and `.validate`. Use `capability.search`, `capability.describe`, and `capability.invoke` with the available version and current handle.
2. Read before editing and use the exact revision. The event edit supports only an existing retained Show Text command run and the first switch condition of an existing page. Read `references/native-preservation.md` for constraints before editing. The database tool patches only its declared fields on existing rows.
3. Validate the result and report the receipt's persistence status. These edits are editor drafts; saving and native export are separate. Validation does not prove native round-trip equality or gameplay behavior.

These tools do not create or rearrange event pages, add or rewire commands, change native IDs, create or delete rows, or edit arbitrary page conditions. If a retained field is missing or a requested operation is unsupported, report the gap rather than replacing native data.
