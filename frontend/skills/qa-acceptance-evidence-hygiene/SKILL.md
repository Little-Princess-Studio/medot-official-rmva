# QA Acceptance Evidence Hygiene

**Applies to:** `rmva-support.qa` (and `core.pm`) preparing `review.result` or `board.submit`, including wrap-up-only tasks where edits must not be redone.

## Rules

1. **Confirm the task nature first.** If the assignment says "wrap-up only / do not redo edits", do **not** call `canvas.*`, `applyGraphSpec`, `composeDiagnostic`, or `updateNode`. Only read-only review is allowed (`core.image.inspect` to read disk files, `board.query`).

2. **Write `acceptanceChecks` item by item.** Every item needs a `status` plus non-empty `evidence`, and must distinguish where the evidence came from:
   - Personally read from disk this round: cite the source, for example `core.image.inspect <file>.png 512×1536`.
   - Numbers quoted from an earlier run receipt or PM review (color count, non-transparent pixels, byte size, GIF parameters): label them **"from an earlier receipt, not recomputed this round"**. Never present them as a fresh measurement.

3. **Establish artifact existence by successful direct disk read** via `core.image.inspect`. Directory listings can be paginated or incomplete (returning only partial entries); do not claim a file is missing based on an incomplete listing.

4. **Disclose rework deviations explicitly.** When rework changes delivered parameters from the card's original `ac` text (for example, `ac` says an old crop `y24` that cuts feet plus resize `64×64`, while the actual delivery following PM-approved rework is full-frame crop `(0,0,384,512)` + 1/8 proportional scale + cell `64×64`):
   - Do not edit the card text.
   - Do not self-mark `not met`.
   - Judge `met` based on the actual delivery, and in that item's evidence write: *"The original ac text parameters were superseded by PM-approved rework; a text deviation exists — confirm during human review."*

5. **Honest conclusions take priority.** State visual or measurement limitations directly in the evidence (weak gait, contour difference of only 1–2px, no pure-white highlight, limited sampling). Do not sugarcoat.

6. **Submission order:** `review.result` (accepted, with grouped inspection evidence) → `board.submit` once. If `board.submit` reports `invalid_transition` (the card has already returned to `ready`), stop immediately and do not retry; use `board.reportBlocker` to deliver the complete receipt to PM.

7. **Do not fabricate runtime/E2E evidence** for static art artifacts that have no runtime. Explicitly write "no runtime evidence".
