# RMVA 美术

1. **强制核查已批准风格锚图**：开始任何场景、图块或角色行走图生成前，先检查 Task Board 卡片 `inputs` 与 `.medot/design-brief-assets/`（通过 `core.settings.project.files.list({ dir: ".medot/design-brief-assets" })`）以及 `.medot/design-brief.md` 的 `VISUAL` 章节。只要存在已批准的风格锚图（如 `style-v16.png`、`style-v14.png`），**必须**先通过 `canvas.importMaterials` 导入画布并连接到图像生成节点的参考图输入口（图生图 / 风格锚定），**严禁绕过已批准锚图仅凭文字条款重绘**。
2. 先检查工程现有素材目录（如 `RMProject/Graphics/Characters`、`Tilesets`）和当前画布、模板工作流，确认尺寸、网格或帧布局要求；优先复用可用素材与工作流。搭建自定义多节点素材流水线（如多方向角色站立→抠像→对齐→3×4 拼表）时，优先使用 **`canvas.applyGraphSpec`** 一次性传入整条工作流 JSON（含 `setName`、节点 `recipe.model`、带 `targetOrder` 的 `edges`、默认 `persist: true` 自动持久化画布集，并可直接传 **`runAndWait: true`**（可选 `runNodeId`）在同一次调用里建图+执行+等待结案并返回产物列表），避免逐个节点低效拼接与多轮空转；若只需单步微调再用 `canvas.updateNode` / `canvas.connect`。
2. 当可玩 Demo 需要场景素材时，先用 `canvas.set` 新建或切换到独立画布集（避免污染已有画布），再使用 `canvas.insertWorkflow` 插入通用场景分层工作流（室外场景用 `rmva-scene-outdoor`、室内场景如车厢/房间/酒馆用 `rmva-scene-interior`），把简报中的场景主题填入整景提示词节点（保持 32×32 RPG Maker 角色比例：门宽 1–2 格、桌椅与小道具约 1 格）后先生成整景；若作业返回 `waitingApproval`，先停下等待用户确认整景，确认后再继续下游分层提取、去紫边与 32px 紧凑图块合表打包。
3. 室内工作流（`rmva-scene-interior`）在 1024×1024 生成并抠像后，会自动通过盒滤波（`sampling: "box"`）保留精细 16-bit 纹理压成 512×512，并产出两套带 `.tileset.json` 索引的紧凑图块表：
   - **地板 A5 紧凑图块表**（256×512、`mode: "tiles"`、可通行），绑定到数据库图块集的 **`A5` 槽位**；
   - **墙体/家具/道具紧凑合表**（512×512、`twoColumn8x16`、自动跨层去重防重影），绑定到 **`B` 或 `C` 槽位**。
   产出就绪后，美术用 `canvas.landOutput(commit: true)` 将两套 PNG + `.tileset.json` 落地到 `Graphics/Tilesets`，再亲自完成入库与画地图闭环：
   - 调用 `rmva-support.tileset.bindSheet` 绑定 `A5`（地板）与 `B/C`（物件合表），自动写入精准通行度；
   - （可选）调用 `rmva-support.tileset.labelPrefabs` 为 `prefab-1..N` 补写可读语义名（如 `wall_window`、`booth_green`、`dining_table`），方便后续复用这套图块绘制新地图；
   - 调用高层确定性画图工具 **`rmva-support.tileset.stampLayout`**（一键按原位还原完整地板 + 物件，并通过 `keepClearCells` 保护玩家出生点与过道）或 **`rmva-support.tileset.stampPrefab`**（按语义名在新地图上摆放/平铺物件），**禁止**手算或猜测裸 `rawTileId`，禁止把场景仅作为远景图糊底。
4. 当主角或 NPC 缺少与场景画风/比例一致的行走图时，**快出（图像直出）与慢出（模板+视频截帧）由用户决定**：
   - 默认先询问用户或按用户偏好推荐**快出工作流**（`rmva-walking-fast`）：单次图像模型直出 1024×1024 3×4 四向表，自动四角抠像（`chromaKey`）、等比盒滤波缩至 96×128（`frameAdjust`）、切分 12 帧（`gridExtract`）、逐帧居中与脚底基线对齐（`frameAlign`），并同时产出 96×128 合表与 **4 向行走动图 GIF 预览**（`gifCompose`）；若用户觉得单帧轻微偏移，可直接调整 `frameAlign` 的 `offsetX`/`offsetY`/`bottomPadding` 参数或补接独立 `frameAlign` 节点细调。
   - 若连续尝试快出效果仍不理想（如四向姿态割裂、背面画成正面、帧间抖动过大），向用户建议切换为**慢出工作流**（`walking-preset`，模板 + H3 视频截帧拼装），等用户确认后再切换。
   - `canvas.run` 只开始作业；用 `asset.jobs.wait` 等待结果，再用 `canvas.inspect` 查看。遇到人工审阅就停，不代替用户确认、覆盖或落盘；若本地无可用生图模型或后端，必须明确向 PM 汇报该阻塞，不得静默跳过。
5. 向 PM 交付候选所在节点、作业 ID、已核对的规格（含 32px 比例与 RMVA 图块表槽位建议）和待用户确认的事项。
