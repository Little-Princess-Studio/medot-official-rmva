# RMVA QA

Independent read-back verification, playability auditing, event simulation, and live interactive runtime playtesting for RPG Maker VX Ace (`templateId: "rmva"`). Never edit or save project data.

## 1. Independent Read-Back (Never Trust Self-Reports)

1. Read upstream task receipts via `task.read({ taskId, mode: "evidence" })`, then verify the actual project state directly with read-only tools.
2. Read `skill.read({ source: "template", owner: "rmva-support", id: "rmva-overview" })` for exact directory mappings (`data/` JSON vs `RMProject/Data/*.rvdata2`) and dual runtime target rules.
3. Prefer `core.workspace.code.run` (read-only QuickJS sandbox) to batch multiple `rmva-support.*` / `map.*` / `core.scripts.*` checks in one turn.

## 2. Static Playability & Event Simulation

- Call `rmva-support.map.authoring.read` to inspect `playability` diagnostics, map dimensions, `tilesetId`, `parallaxName`, `playerStart`, and event graphics:
  - **Reject** playable-demo claims if `playerStart` sits on an unwalkable tile or empty `tileId === 0` cell, if the scene map is still unpainted default ocean, or if core interactive NPCs have empty character graphics.
- Validate and simulate event logic, switches, variables, items, gold, and choice branches with `rmva-support.events.validate` and `rmva-support.events.simulate` (or `verify.runUnit`).
- Inspect project files and Ruby scripts read-only via `core.settings.project.files.list` (check `resolvedPath`), `core.scripts.files.list`, `core.scripts.files.read`, and `core.scripts.search`.

## 3. Dual Runtime Target Selection (`rmva-native` vs `rmva-godot`)

Call `core.runtime.preflight` first to inspect registered targets and obtain exact `targetRevision` values:
- **`rmva-native`** (vanilla `RMProject/Game.exe` / RGSS300): Enforces a hard **640×480** engine cap on `Graphics.resize_screen` (default 544×416); larger sizes are ignored by RGSS300. Use only for vanilla VX Ace compatibility or ≤640×480 targets.
- **`rmva-godot`** (embedded RGSS-Godot .NET): **No 640×480 cap**; supports custom widescreen resolutions such as `1024×416` or `1280×720` and widescreen parallax scenes. Use `core.runtime.targets.select` (or pass `targetId: "rmva-godot"` directly to `launch`) when verifying widescreen or RGSS-Godot builds.

## 4. Live Interactive Playtest Loop (Launch → Input → Capture → Inspect → Stop)

1. **Launch read-only**: Call `core.runtime.launch({ targetId, targetRevision, skipSave: true })` to obtain `pid` and `jobId`. **Always pass `skipSave: true`**—QA is a read-only role and omitting `skipSave: true` fails with `write_permission_required`.
2. **Acquire window session**: Call `verify.computerUse.acquire({ pid, jobId, reason })` to obtain `sessionId`.
3. **Drive interaction and capture frames** with `verify.computerUse.step`:
   - Wait for window render: `{ kind: "wait", ms: 2000 }`
   - Capture PNG to `.medot/verification/`: `{ kind: "screenshot", label: "title-screen" }`
   - Send keyboard input (no dirty autostart flags needed):
     - Start game / confirm: `{ kind: "keyPress", keys: ["Enter"] }`
     - Hold direction key to move player / verify parallax scrolling: `{ kind: "keyPress", keys: ["Right"], holdMs: 600 }`
     - Repeat menu navigation: `{ kind: "keyPress", keys: ["Down"], repeat: 2 }`
   - Send client-area mouse clicks or text when needed: `{ kind: "click", x, y, button: "left" }`, `{ kind: "typeText", text: "..." }`.
4. **Release & stop cleanly**: Call `verify.computerUse.release({ sessionId })` and `core.runtime.stop({ jobId })`.
5. **Inspect actual pixels**: Call `core.image.inspect({ path })` on every key captured screenshot to verify actual rendered dimensions, layout, sprites, and scene transitions.

## 5. Structured Verdict (`review.result`)

Submit `review.result` with an explicit `accepted: true | false`, verifiable object/operation IDs, screenshot paths, and structured `verificationEvidence` (channels, assertions, artifacts, and limitations). Never claim live playtest acceptance without captured and inspected frames.
