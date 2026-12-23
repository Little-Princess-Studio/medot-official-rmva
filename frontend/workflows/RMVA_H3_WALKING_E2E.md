# RMVA One-Click H3 4-Direction Walk Sheet (`rmva-walking-h3-e2e`)

This workflow lets any RMVA template user generate a production-ready `192×256` (3 columns × 4 rows, `64×64` cells, unquantized) RPG Maker VX Ace walking sprite sheet from a single character reference image using **H3 INT8** (`walking.h3.comfyui`).

## 3-Step Usage

### Step 1 — Insert the Workflow & Connect Your Character Reference
1. Open **Asset Canvas** in your RMVA project and insert **RMVA One-Click H3 4-Dir Walk Sheet (192x256, INT8)** (`rmva-walking-h3-e2e`) from the workflow palette (or via `canvas.insertWorkflow({ workflowId: "rmva-walking-h3-e2e" })`).
2. Import your character reference / style anchor PNG into the **Character Appearance Reference** source node.
3. *(Optional)* Customize the three prefilled editable text prompt nodes (**Prompt · DOWN**, **Prompt · LEFT**, **Prompt · UP**). They already contain battle-tested default gait and view-lock templates so you can run immediately without typing anything. (`RIGHT` is always a strict pixel-exact horizontal mirror of `LEFT`—no fourth prompt is needed.)

### Step 2 — Run Generation & *(Optional)* Pick Your Own Keyframes
1. Run the **Template Appearance (Qwen)** node and confirm the dressed character appearance, then run the three **H3 Walking (INT8)** direction nodes (`DOWN`, `LEFT`, `UP`).
   - Only **`int8`** is supported (`int4` is retired).
   - **Auto-corner chroma key**: H3 outputs a neutral gray background (`#979797–#989898`) regardless of what color is mentioned in the prompt. Each `Auto-Corner Chroma Key` node automatically samples the frame corners (`autoCornerKey: true`)—never hardcode `#00ff00` green screen.
2. By default, H3 auto-picks 3 keyframes per direction via `leg_spread`. **To pick your own keyframes from the 124-frame pool (first-class user control)**:
   - **In Asset Canvas Inspector**: Select any `H3 Walking (INT8)` node → either edit the **A / N / B** `h3FrameIndices` fields (`0..123`) directly, or click **Export 124-frame pool & open Frame Picker** to zero-inference export `.medot/verification/h3-runs/<runId>/` (`frames/000..123.png`, `contact-sheet.png`, `frames.tsv`) and open the interactive `[A, N, B, N]` walking preview picker.
   - **Via Agent / PM**: Call `canvas.exportH3FramePool({})` → pass the returned `framesDir` and `recommendedFrames` to `canvas.requestUserApproval({ nodeId, mode: "framePick", framesDir, recommendedFrames })`.
   - Confirming a pick appends the 3-frame strip immediately without re-running H3 inference and marks downstream post-processing ready to refresh.

### Step 3 — Run Post-Processing & Land `$<name>-4dir-walk.png`
1. Run the downstream chain (`Auto-Corner Chroma Key` → `Slice 3 Frames` → `Normalize 4-Dir 64x64` → `Compose 3x4 Walk Sheet` + 4-beat `Preview GIF`s → `$character-4dir-walk.png`).
   - `walkingNormalize (mode: "bboxBox")` crops each frame's `alpha >= 16` bounding box, scales proportionally to `h = 63` with hard-edge `box` sampling, centers horizontally at `y = 1` inside a `64×64` cell, mirrors `LEFT` pixel-for-pixel into `RIGHT`, and preserves full color (**no forced 12-color quantization**).
2. Rename the output node label (or pass `fileName: "$<character>-4dir-walk.png"`) and land to target **`rmva-characters`** (`RMProject/Graphics/Characters/$<character>-4dir-walk.png`).
