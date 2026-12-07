# Artist Self-Check After Generation

**Applies to:** `rmva-support.artist` after `canvas.run` produces a new candidate (`variant` of a generation node) and **before** writing a handoff receipt to PM.

## Core Principle

"I do not have pixel preview permission" is **false**. `rmva-support.artist` has `core.image.inspect` (and `core.image.composeDiagnostic`) to inspect both canvas node outputs and project image files. **Never skip self-checking on that excuse.** PM and the user make the final art decision, not the first-pass defect check.

## Step 1: Retrieve the New `variantId`

After `canvas.run` returns `waitingApproval`:
1. Call `canvas.inspect({ nodeId })` and read `selectedVariantId` or `variants[].id` to obtain the new candidate variant ID.
2. **NEVER** call `asset.jobs.wait` or any polling loop on a job whose status is `waitingApproval`. Polling a paused approval gate triggers the stall guard (`repeated stall`) and aborts the entire run.

## Step 2: Inspect Full Image and Zoomed Details

1. Inspect the full candidate first:
   ```json
   { "nodeId": "<node-id>", "variantId": "<variant-id>", "maxSide": 1024, "checkerboard": false }
   ```
   (Use `checkerboard: true` when checking alpha cutout / chroma-key cleanliness.)
2. When verifying fine pixel details (hair/accessory contours, hands/feet grounding, edge cleanliness, tiny motifs), build a zoomed diagnostic composite with `core.image.composeDiagnostic`:
   - Use the landed or exported raster image as the base and add overlays from the same image with `sourceRect` + `scale` (`2`–`6`x nearest-neighbor zoom) to inspect critical crops side by side.
   - Write diagnostic composites only under `.medot/verification/*.png`.
   - **Input format constraint:** `core.image.composeDiagnostic` only accepts real raster files (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`). It rejects `canvas://` pseudo-URLs and `.bin` paths.

## Step 3: Mandatory 5-Point Self-Check (Answer Every Item Explicitly)

Report concrete, verifiable pixel observations for all five items—never omit an item:

1. **Orientation & Perspective:** Confirm whether the subject's facing direction (face, body, feet/toes, or primary facade) strictly matches the requested direction, with no unintended 3/4 turn, mirror flip, or perspective drift.
2. **Key Silhouette & Fine Details:** Check task-specific critical contours and small structures (e.g., whether open strands/gaps stay open rather than closing into rings, facial features, accessories, limb/pixel edges, and whether the solid/transparent background shows cleanly where expected).
3. **Pose, Grounding & Depth:** For action/walking frames, verify weight-bearing vs. lifted limbs (measure and report pixel-level height difference relative to the grounded foot/baseline when no ground line exists), foreground vs. background limb shading separation, and clear separation from the backdrop.
4. **Identity & Style Consistency:** Cross-check against the approved style anchor and character/scene reference: palette, hair/costume silhouette, count and orientation of distinctive props/motifs, pixel density, and outline style.
5. **Composition & Cleanliness:** Confirm framing scale (e.g., subject height proportion and centering), single-subject count when required, and absence of stray grids, text/watermarks, clipped limbs, or unwanted extra figures/artifacts.

## Step 4: Write an Objective Handoff Receipt

- Record all five observations factually with concrete measurements or visual facts (e.g., *"front foot baseline at y=842, rear lifted sole at y=818 (+24px clearance with clean background underneath); motif count matches anchor (1)"*).
- **Do not** write subjective approval labels (*"looks great"*, *"passes"*, *"acceptable"*)—final judgment belongs to PM and the user.
- If any requirement is unmet or uncertain, state **unmet** plainly without sugarcoating.

## Common Misjudgments to Avoid

- **Guessing details from a downscaled overview:** Never infer whether a tiny contour is open/closed or cleanly separated from a full-frame thumbnail—crop and zoom 3x+ with `core.image.composeDiagnostic` before judging.
- **Skipping grounding checks because there is no drawn floor line:** Always use the opposite foot or a shared reference landmark as the baseline and report the pixel height delta.
- **Inspecting only the full frame:** Small regions (headgear, ahoge/hair tips, hands, footwear, emblems, tile seams) must be cropped and magnified individually.
