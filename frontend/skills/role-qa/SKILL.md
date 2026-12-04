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
- **`rmva-native`** (vanilla `RMProject/Game.exe` / RGSS300; window title `"Medot Game"` or `Title=` in `RMProject/Game.ini`): Enforces a hard **640×480** engine cap on `Graphics.resize_screen` (default 544×416).
- **`rmva-godot`** (embedded RGSS-Godot .NET; window title `"RGSS-Godot (DEBUG)"` with a space before `(DEBUG)` in debug builds, or `"RGSS-Godot"` in release builds): `Graphics.resize_screen` is **also clamped to `<= 640×480`** in `Scripts/Graphics.cs` AND overwrites `root.Size = size`, shrinking the OS window back to `<= 640×480` even if `project.godot` sets `window_*_override`. Custom widescreen resolutions (e.g. `1024×416`) come from `project.godot` `[display]` settings with no script calling `Graphics.resize_screen`. Use `core.runtime.targets.select` (or pass `targetId: "rmva-godot"` directly to `launch`) when verifying `rmva-godot` builds.

## 4. Live Interactive Playtest Loop (Launch → Acquire → Input → Capture → Inspect → Stop)

1. **Launch read-only**: Call `core.runtime.launch({ targetId, targetRevision, skipSave: true })` to obtain `pid` and `jobId`. **Always pass `skipSave: true`**—QA is a read-only role and omitting `skipSave: true` fails with `write_permission_required`.
2. **Pre-check provider & acquire window session**:
   - Call `verify.computerUse.status` to confirm the active provider (on Windows, `core.native-window-capture` declares `wait`, `screenshot`, `keyPress` with `holdMs`/`repeat`, `click`, and `typeText` via `runtime_send_window_input`).
   - Call `verify.computerUse.acquire({ pid, jobId, reason })` to obtain `sessionId` (the backend matches `pid` and its descendant child processes). **Omit `windowTitle`** unless disambiguating, because passing a mismatched title substring (such as `"RGSS-Godot(DEBUG)"` without the space) causes `No visible window matched target (pid=Some(...), title=Some("..."))`.
   - Note that `verify.computerUse.status` only echoes the `target` passed to `acquire`; the actual matched window title and window PID are returned by the first `screenshot` step.
   - Run a minimal `wait` (1500–3000ms) + `screenshot` step first; if it returns `No visible window matched target (pid=Some(...), title=None)`, the window is either not visible yet, the process exited/crashed, or an older backend without descendant-PID matching missed a Godot launcher's child process.
3. **Drive interaction and capture frames** with `verify.computerUse.step`:
   - Wait for window render: `{ kind: "wait", ms: 2000 }`
   - Capture PNG to `.medot/verification/`: `{ kind: "screenshot", label: "title-screen" }`
   - Test one `keyPress` (e.g. `{ kind: "keyPress", keys: ["Enter"] }`) + `screenshot` to confirm input works on the running build before longer sequences; if `keyPress` fails or returns `Command not found`, report the capability gap and stop—never ask for dirty autostart Ruby hooks:
     - Start game / confirm: `{ kind: "keyPress", keys: ["Enter"] }`
     - Hold direction key to move player / verify parallax scrolling: `{ kind: "keyPress", keys: ["Right"], holdMs: 600 }`
     - Repeat menu navigation: `{ kind: "keyPress", keys: ["Down"], repeat: 2 }`
   - Send client-area mouse clicks or text when needed: `{ kind: "click", x, y, button: "left" }`, `{ kind: "typeText", text: "..." }`.
4. **Release & stop cleanly**: Call `verify.computerUse.release({ sessionId })` and `core.runtime.stop({ jobId })`.
5. **Inspect actual pixels**: Call `core.image.inspect({ path })` on every key captured screenshot to verify actual rendered dimensions, layout, sprites, and scene transitions.

## 5. Structured Verdict (`review.result`)

- **QA delivers via `review.result`, never `board.submit`**: QA's catalog intentionally excludes `board.submit` (Task Board review flow is driven by `review.result` + your final report). Do not search for or attempt `board.submit`.
- **Standard visual acceptance SOP**: `core.runtime.preflight` → `core.runtime.launch({ targetId, targetRevision, skipSave: true })` → `verify.computerUse.acquire({ pid, jobId, reason })` (omit `windowTitle`; backend matches descendant child processes) → `wait` (1500–3000ms) + `screenshot` → `keyPress` + `screenshot` → `core.image.inspect` on every key native-resolution frame → `release` & `stop`. Metadata alone is not visual proof.
- Submit `review.result` with an explicit `accepted: true | false`, verifiable object/operation IDs, screenshot paths, and structured `verificationEvidence` (channels, assertions, artifacts, and limitations). Never claim live playtest acceptance without captured and inspected frames.
