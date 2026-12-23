/**
 * walkSheetLedger.ts — ac-1 总账（32 条）：ds-adventure 两周踩坑 → rmva 模板落点。
 * 每条 = id + 领域 + 触发判据 + 唯一正解 + 模板落点（哪个 skill / 哪个门 / 哪个工具）。
 * 可直接通过 walk_sheet.ledger 取，或看 docs/WALK-SHEET-LESSON-LEDGER.md。
 */
export interface LedgerEntry {
  id: string;
  area: string;
  trigger: string;
  answer: string;
  home: string;
}

export const WALK_SHEET_LEDGER: LedgerEntry[] = [
  { id: 'L01', area: 'frameAdjust.cell', trigger: '成品每格是近一米宽的空画布，角色只是中间一个小点，且不报错', answer: 'cell 是输出画布 = 64×64；内容尺寸是 resize=68×68；offset=-3,-3', home: 'skill §2 · walk_sheet.plan · guard G0/G2 fix' },
  { id: 'L02', area: 'frameAdjust.resize', trigger: 'resize 也填 64 → 角色缩到 60 以下 / 贴不到底', answer: 'resize=68×68（= cell+4），让 68 内容溢进 64 画布再裁', home: 'walk_sheet.plan step2 · guard G2' },
  { id: 'L03', area: 'frameAdjust.offset', trigger: '内容偏到一边 / 左右不居中', answer: 'offset={-3,-3}：68 内容居中放进 64 画布', home: 'walk_sheet.plan step2' },
  { id: 'L04', area: 'sampling', trigger: '成品边缘发糊、颜色数破万（实测 $whale-4dir-v2 = 15357 色 vs $claude-4dir-walk = 12 色）', answer: 'sampling=box（Medot 统一默认；nearest 可选作硬边备选）；禁 lanczos/bilinear/bicubic', home: 'skill §2 · guard G7 fix' },
  { id: 'L05', area: 'chromaKey', trigger: '边缘半透明绿毛，深色地形上明显', answer: 'keyColor=#00ff00, tolerance=60, smoothness=0, spill=0', home: 'skill §1 · guard G8/G9' },
  { id: 'L06', area: '列序', trigger: '角色走路抽动（中间帧被播两次）', answer: '每行 [步A, 中性, 步B]；RMVA 播放序 1→2→3→2，中间列播两次', home: 'skill §2 · 面板列序表' },
  { id: 'L07', area: 'right 行', trigger: 'right 行与 left 行不像同一个角色 / 多花一次生成', answer: 'right 一律由 left 经 mirrorFrames{axis:"horizontal"} 水平镜像，绝不单独生成', home: 'skill §2 · walk_sheet.plan' },
  { id: 'L08', area: 'up 行（背面锁）', trigger: 'up 行尾巴每帧同侧 → 抽搐', answer: 'up 行背面锁：只镜 up 行的中性帧（中间列 columns:[1]）', home: 'walk_sheet.plan step3 · skill §1' },
  { id: 'L09', area: 'mirrorFrames 位置', trigger: '先镜后缩 → 相位错/变形', answer: 'mirrorFrames 必须夹在 frameAdjust 之后、frameAlign 之前', home: 'walk_sheet.plan 步骤顺序 · skill §1' },
  { id: 'L10', area: '12 色锁板', trigger: '唯一色 >12，同屏发灰', answer: '唯一色 ≤12（12 色锁板）', home: 'guard G7' },
  { id: 'L11', area: '半透明', trigger: '边缘出现 α 过渡像素', answer: '半透明像素 ≤2%；半透明 = Σ(nonTransp@α16 − nonTransp@α255)', home: 'guard G8（core.image.measure 测两次）' },
  { id: 'L12', area: '绿残留', trigger: '背景抠不干净，残留绿边', answer: '绿残留 = 0；源图背景必须纯 #00ff00', home: 'guard G9' },
  { id: 'L13', area: '脚底', trigger: '角色悬浮 4–8px（源脚底没贴 cell 底）', answer: 'canonical 每帧 y+h==64；legacy 脚底基线极差 ≤4px', home: 'guard G5' },
  { id: 'L14', area: '水平中心', trigger: '角色左右抖', answer: '逐帧 |center−32| ≤2px 且极差 ≤4px；frameAlign horizontal=center', home: 'guard G6' },
  { id: 'L15', area: 'frameAlign', trigger: '角色悬空 / 切头', answer: 'horizontal=center, vertical=bottom, bottomPadding=0', home: 'walk_sheet.plan step4' },
  { id: 'L16', area: '帧高', trigger: '一帧高一帧矮', answer: 'canonical 逐帧高 60–64', home: 'guard G2' },
  { id: 'L17', area: '跨帧高差', trigger: '同行三帧高度不一致 / 不同方向比例漂移', answer: '同行跨帧高差 ≤2；canonical 全表 ≤2，legacy 全表 ≤4', home: 'guard G3 / G4' },
  { id: 'L18', area: 'composeSpriteSheet.columns', trigger: '拼出来不是 192×256', answer: 'RMVA 成品 columns=3 → 192×256；256px 素材板 columns=1 → 768×1024；两目标不可混用', home: 'walk_sheet.plan{target} · guard G0 fix' },
  { id: 'L19', area: 'composeSpriteSheet flags', trigger: '256×256 / 格子间有缝 / 非 png', answer: 'padding=0, powerOfTwo=false, outputFormat=png', home: 'walk_sheet.plan step5 · guard G0' },
  { id: 'L20', area: '行序', trigger: '方向错位（down 播成 up）', answer: '行序自上而下 down / left / right / up；3 列 × 4 行 = 12 格', home: 'skill §2 · guard G1' },
  { id: 'L21', area: 'canvas.landOutput', trigger: 'targetId 报错 / 产物落错地方', answer: 'targetId 只能取 canvas.catalog 白名单；.medot/verification 不是合法 target', home: 'walk_sheet.landing_targets · skill §4' },
  { id: 'L22', area: 'board.submit', trigger: '提交被拒或产物找不到', answer: 'outputs 路径必须 RMProject/ 前缀且文件真实存在（先落盘再提交）', home: 'walk_sheet.landing_targets' },
  { id: 'L23', area: 'canvas.run 失败回执', trigger: '只看回执读不出原因（没有 errorCode）', answer: '两型：{status:"blocked"} 或 ~2000 字符 error 文本；真实错误只在节点级 error 字段；不要引用「请输入 1–2000 个字符的提示词，并选择支持的尺寸。」（假线索）', home: 'skill §4' },
  { id: 'L24', area: 'waitingApproval', trigger: '卡住 / 授权被吊销', answer: 'waitingApproval 状态绝不轮询，等审批完成事件', home: 'skill §4' },
  { id: 'L25', area: 'canvas epoch', trigger: 'canvas_scope_changed 后疯狂重试', answer: 'epoch 自增时同一调用只重试 1 次，禁止循环重建画布', home: 'skill §4' },
  { id: 'L26', area: 'canvas.applyGraphSpec', trigger: '画布被清空 / 校验探针打乱状态', answer: '绝不传 setName、绝不传 clearFirst；applyGraphSpec 有 ~500ms 自动落盘副作用，不当校验探针', home: 'skill §4' },
  { id: 'L27', area: '生成节点字段组合', trigger: '生成节点必 error（completedTargets 0/1，ComfyUI 从未入队）', answer: 'referenceMode="templateAppearance" + pipeline="qwenTemplate" 不可同写；普通节点 provider="comfyui", model="qwen_image_2.1_int8_convrot.safetensors", size="1024x1024", prompt ≤2000 字符', home: 'skill §1/§4' },
  { id: 'L28', area: '交付物格式', trigger: '静态图交付动画类需求被驳回', answer: '动画 / 行走图一律 GIF（或 PNG 帧序列 + GIF），禁静态图替代', home: 'skill §4' },
  { id: 'L29', area: '画布并发', trigger: '同一画布连打多次 canvas.run，旧作业被作废', answer: '一块画布一次一个作业（artist 画布串行）', home: 'skill §4' },
  { id: 'L30', area: '生成 prompt', trigger: 'prompt 超长被拒', answer: 'prompt ≤2000 字符（含朝向句）', home: 'skill §4' },
  { id: 'L31', area: '输出文件名', trigger: '$ 前缀丢了 → RMVA 不当单角色 3 帧图集', answer: 'RMProject/Graphics/Characters/$<name>.png，$ 前缀不能丢', home: 'walk_sheet.landing_targets · skill §2' },
  { id: 'L32', area: '输入形态', trigger: '以为必须接生成模型才能做原型图', answer: '形态 A（已验收）：每方向 1 张 3 帧横排、共 4 张，纯 #00ff00 背景；链路是确定性像素处理；三帧必须等宽裁剪（crop 三等分）', home: 'skill §5 · docs/WALK-SHEET-NODE.md §5' }
];

export function ledgerMarkdown(): string {
  const lines = ['# Walk-sheet 踩坑总账（32 条）', '', '| ID | 领域 | 触发判据 | 唯一正解 | 模板落点 |', '|---|---|---|---|---|'];
  for (const entry of WALK_SHEET_LEDGER) {
    lines.push('| ' + entry.id + ' | ' + entry.area + ' | ' + entry.trigger + ' | ' + entry.answer + ' | ' + entry.home + ' |');
  }
  return lines.join('\n');
}
